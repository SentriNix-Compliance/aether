import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const { goal } = await request.json()

    if (!goal) {
      return NextResponse.json({ error: 'No goal provided' }, { status: 400 })
    }

    // Always attempt a web search first for the goal
    let searchContext = ''
    try {
      const tavilyRes = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: process.env.TAVILY_API_KEY,
          query: goal,
          max_results: 5,
          include_answer: true
        })
      })

      if (tavilyRes.ok) {
        const data = await tavilyRes.json()
        const answer = data.answer ? `Summary: ${data.answer}\n\n` : ''
        const results = data.results
          ?.map((r: any) => `${r.title}\n${r.content}`)
          .join('\n\n') || ''
        searchContext = answer + results
      }
    } catch {
      // Continue without search if it fails
    }

    const userMessage = searchContext
      ? `Goal: ${goal}\n\nWeb search results:\n${searchContext}\n\nUse the search results above to answer the goal. If the results are not relevant, say so and answer based on your knowledge.`
      : goal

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
        messages: [{ role: 'user', content: userMessage }]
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