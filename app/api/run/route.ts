import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const { goal } = await request.json()

    if (!goal) {
      return NextResponse.json({ error: 'No goal provided' }, { status: 400 })
    }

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

    const data = await response.json()

    if (data.error) {
      return NextResponse.json({ error: data.error.message || JSON.stringify(data.error) }, { status: 500 })
    }

    // Tool use path
    if (data.stop_reason === 'tool_use') {
      const toolUse = data.content?.find((block: any) => block.type === 'tool_use')

      if (toolUse?.name === 'web_search') {
        const searchQuery = toolUse.input?.query || goal
        let searchResult = 'No results found.'

        try {
          const searchRes = await fetch('https://api.tavily.com/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              api_key: process.env.TAVILY_API_KEY,
              query: searchQuery,
              max_results: 5,
              include_answer: true
            })
          })

          if (searchRes.ok) {
            const searchData = await searchRes.json()
            searchResult = searchData.answer || 
              searchData.results?.map((r: any) => `${r.title}: ${r.content}`).join('\n\n') || 
              'No results found.'
          } else {
            searchResult = `Search failed with status ${searchRes.status}`
          }
        } catch (err: any) {
          searchResult = `Search error: ${err.message}`
        }

        const followUp = await fetch('https://api.anthropic.com/v1/messages', {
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
              { role: 'assistant', content: data.content },
              {
                role: 'user',
                content: [{ type: 'tool_result', tool_use_id: toolUse.id, content: searchResult }]
              }
            ]
          })
        })

        const followUpData = await followUp.json()

        if (followUpData.error) {
          return NextResponse.json({ error: followUpData.error.message || 'Follow-up error' }, { status: 500 })
        }

        const textBlock = followUpData.content?.find((block: any) => block.type === 'text')
        return NextResponse.json({ result: textBlock?.text || JSON.stringify(followUpData) })
      }
    }

    // Normal text response
    const textBlock = data.content?.find((block: any) => block.type === 'text')
    return NextResponse.json({ result: textBlock?.text || JSON.stringify(data) })

  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 })
  }
}