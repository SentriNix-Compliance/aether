import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const { goal } = await request.json()

    if (!goal) {
      return NextResponse.json({ error: 'No goal provided' }, { status: 400 })
    }

    // First call — let Claude decide if it needs to search
    const firstResponse = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY!,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5-5',
        max_tokens: 1024,
        tools: [
          {
            name: 'web_search',
            description: 'Search the web for current information. Use this when you need up-to-date facts, news, research, or data.',
            input_schema: {
              type: 'object',
              properties: {
                query: { type: 'string', description: 'The search query' }
              },
              required: ['query']
            }
          }
        ],
        messages: [{ role: 'user', content: goal }]
      })
    })

    const firstData = await firstResponse.json()

    if (firstData.error) {
      return NextResponse.json({ error: firstData.error.message }, { status: 500 })
    }

    // If Claude wants to use the tool
    if (firstData.stop_reason === 'tool_use') {
      const toolUseBlock = firstData.content.find((b: any) => b.type === 'tool_use')

      if (!toolUseBlock) {
        return NextResponse.json({ error: 'Tool use requested but no tool_use block found' }, { status: 500 })
      }

      const query = toolUseBlock.input?.query || goal
      let searchContent = 'No results found.'

      try {
        const tavilyRes = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: process.env.TAVILY_API_KEY,
            query,
            max_results: 5,
            include_answer: true
          })
        })

        if (tavilyRes.ok) {
          const tavilyData = await tavilyRes.json()
          searchContent = tavilyData.answer ||
            tavilyData.results?.map((r: any) => `${r.title}\n${r.content}`).join('\n\n') ||
            'No results found.'
        }
      } catch {
        searchContent = 'Search request failed.'
      }

      // Second call — return the tool result correctly
      const secondResponse = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY!,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: 'claude-sonnet-5-5',
          max_tokens: 1024,
          messages: [
            { role: 'user', content: goal },
            { role: 'assistant', content: firstData.content },
            {
              role: 'user',
              content: [
                {
                  type: 'tool_result',
                  tool_use_id: toolUseBlock.id,
                  content: searchContent
                }
              ]
            }
          ]
        })
      })

      const secondData = await secondResponse.json()

      if (secondData.error) {
        return NextResponse.json({ error: secondData.error.message }, { status: 500 })
      }

      const finalText = secondData.content?.find((b: any) => b.type === 'text')?.text
      return NextResponse.json({ result: finalText || 'No final text returned' })
    }

    // No tool needed — return normal response
    const text = firstData.content?.find((b: any) => b.type === 'text')?.text
    return NextResponse.json({ result: text || 'No text returned' })

  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Unexpected error' }, { status: 500 })
  }
}