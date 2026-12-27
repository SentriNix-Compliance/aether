import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  const { goal } = await request.json()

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
      messages: [
        {
          role: 'user',
          content: goal
        }
      ]
    })
  })

  const data = await response.json()

  if (!response.ok || data.error) {
    return NextResponse.json({ 
      error: data.error?.message || 'Request failed' 
    })
  }

  // Extract only the text response (skip thinking blocks)
  const textBlock = data.content?.find((block: any) => block.type === 'text')
  const result = textBlock?.text || 'No response'

  return NextResponse.json({ result })
}