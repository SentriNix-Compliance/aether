import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase'

export async function POST(request: Request) {
  try {
    const { goal, agentId } = await request.json()

    if (!goal) {
      return NextResponse.json({ error: 'No goal provided' }, { status: 400 })
    }

    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    // Fetch last 3 results for this agent (memory)
    let memory = ''
    if (agentId) {
      const { data: pastRuns } = await supabase
        .from('agent_runs')
        .select('result, created_at')
        .eq('agent_id', agentId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(3)

      if (pastRuns && pastRuns.length > 0) {
        memory = pastRuns
          .map((run, i) => `Previous result ${i + 1} (${new Date(run.created_at).toLocaleDateString()}):\n${run.result}`)
          .join('\n\n---\n\n')
      }
    }

    // Web search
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
        if (data.answer) parts.push(`Answer: ${data.answer}`)
        if (data.results?.length) {
          parts.push(
            data.results
              .map((r: any, i: number) => `[${i + 1}] ${r.title}\n${r.content}`)
              .join('\n\n')
          )
        }
        if (parts.length) searchContext = parts.join('\n\n')
      }
    } catch {
      // Continue without search
    }

    const prompt = `You are a persistent AI agent. Use previous results (memory) and web search results to answer the goal. Be consistent with past work when relevant.

${memory ? `Memory (previous results):\n${memory}\n\n` : ''}User goal: ${goal}

Web search results:
${searchContext}

Answer the goal. Reference previous results if they are relevant.`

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