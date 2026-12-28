import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const goal = body.goal
    const agentId = body.agentId

    if (!goal) {
      return NextResponse.json({ error: 'No goal provided' }, { status: 400 })
    }

    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    let memorySection = ''

    if (agentId) {
      const { data: pastRuns, error } = await supabase
        .from('agent_runs')
        .select('result, created_at')
        .eq('agent_id', agentId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(3)

      if (!error && pastRuns && pastRuns.length > 0) {
        memorySection = pastRuns
          .map((run, index) => {
            const date = new Date(run.created_at).toLocaleString()
            return `--- Previous result ${index + 1} (${date}) ---\n${run.result}`
          })
          .join('\n\n')
      }
    }

    let searchContext = 'No web search results available.'
    try {
      const tavilyRes = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.TAVILY_API_KEY}`
        },
        body: JSON.stringify({
          query: goal,
          max_results: 5,
          include_answer: true
        })
      })

      if (tavilyRes.ok) {
        const data = await tavilyRes.json()
        const parts: string[] = []
        if (data.answer) parts.push(data.answer)
        if (data.results?.length) {
          parts.push(data.results.map((r: any) => `${r.title}: ${r.content}`).join('\n\n'))
        }
        if (parts.length) searchContext = parts.join('\n\n')
      }
    } catch {
      // ignore
    }

    const prompt = `You are a persistent AI agent with memory of your previous results for this user.

${memorySection ? `YOUR PREVIOUS RESULTS (use these for context):\n${memorySection}\n\n` : 'No previous results yet.\n\n'}CURRENT GOAL: ${goal}

WEB SEARCH RESULTS:
${searchContext}

Instructions:
- If previous results exist, reference them when relevant.
- Do not say you do not have previous results if they are provided above.
- Answer the current goal.`

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY!,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }]
      })
    })

    const data = await response.json()

    if (data.error) {
      return NextResponse.json({ error: data.error.message }, { status: 500 })
    }

    const text = data.content?.find((b: any) => b.type === 'text')?.text
    return NextResponse.json({ result: text || 'No response' })

  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 })
  }
}