import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const { goal } = await request.json()

    if (!goal) {
      return NextResponse.json({ error: 'No goal provided' }, { status: 400 })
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
        if (data.answer) parts.push(`Answer: ${data.answer}`)
        if (data.results?.length) {
          parts.push(
            data.results
              .map((r: any, i: number) => `[${i + 1}] ${r.title}\n${r.content}`)
              .join('\n\n')
          )
        }
        if (parts.length) searchContext = parts.join('\n\n')
      } else {
        const errorText = await tavilyRes.text()
        searchContext = `Search API returned ${tavilyRes.status}: ${errorText}`
      }
    } catch (err: any) {
      searchContext = `Search error: ${err.message}`
    }

    const prompt = `You are an AI agent. Use the web search results below to answer the user's goal. Do not claim you cannot search the web.

User goal: ${goal}

Web search results:
${searchContext}

Answer the goal using the search results above. If the results are useful, base your answer on them.`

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