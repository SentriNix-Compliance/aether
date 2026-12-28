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
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1024,
        tools: [
          {
            name: 'web_search',
            description: 'Search the web for current information. Use this when the user needs up-to-date facts, news, research, or anything you are not certain about.',
            input_schema: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: 'The search query'
                }
              },
              required: ['query']
            }
          }
        ],
        messages: [
          {
            role: 'user',
            content: goal
          }
        ]
      })
    })

    const data = await response.json()

    if (data.error) {
      return NextResponse.json({ error: data.error.message || 'Claude API error' }, { status: 500 })
    }

    // Handle tool use
    if (data.stop_reason === 'tool_use') {
      const toolUse = data.content.find((block: any) => block.type === 'tool_use')

      if (toolUse && toolUse.name === 'web_search') {
        const searchQuery = toolUse.input.query

        // Perform search (using a simple free endpoint or replace with your preferred search API)
        const searchRes = await fetch(
          `https://api.duckduckgo.com/?q=${encodeURIComponent(searchQuery)}&format=json&no_html=1`
        )
        const searchData = await searchRes.json()

        const searchResult = searchData.AbstractText || searchData.Abstract || 'No clear result found. Try a more specific query.'

        // Send result back to Claude
        const followUp = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': process.env.ANTHROPIC_API_KEY!,
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 1024,
            messages: [
              { role: 'user', content: goal },
              { role: 'assistant', content: data.content },
              {
                role: 'user',
                content: [
                  {
                    type: 'tool_result',
                    tool_use_id: toolUse.id,
                    content: searchResult
                  }
                ]
              }
            ]
          })
        })

        const followUpData = await followUp.json()
        const textBlock = followUpData.content?.find((block: any) => block.type === 'text')
        return NextResponse.json({ result: textBlock?.text || 'No response' })
      }
    }

    // Normal text response
    const textBlock = data.content?.find((block: any) => block.type === 'text')
    return NextResponse.json({ result: textBlock?.text || 'No response' })

  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 })
  }
}