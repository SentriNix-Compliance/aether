'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function Home() {
  const [user, setUser] = useState<any>(null)
  const [agents, setAgents] = useState<any[]>([])
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [results, setResults] = useState<Record<string, string>>({})
  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    load()
  }, [])

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      router.push('/login')
      return
    }
    setUser(user)

    const { data } = await supabase
      .from('agents')
      .select('*')
      .order('created_at', { ascending: false })
    setAgents(data || [])
  }

  async function createAgent() {
    if (!name) return
    const { error } = await supabase.from('agents').insert({
      user_id: user.id,
      name,
      goal
    })
    if (error) {
      alert(error.message)
      return
    }
    setName('')
    setGoal('')
    load()
  }

  async function runAgent(agent: any) {
    setResults(prev => ({ ...prev, [agent.id]: 'Running...' }))

    const response = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: agent.goal || 'Help the user' })
    })

    const data = await response.json()
    const result = data.result || data.error || 'No result'

    setResults(prev => ({ ...prev, [agent.id]: result }))

    // Save the result
    await supabase.from('agent_runs').insert({
      agent_id: agent.id,
      user_id: user.id,
      result,
      status: data.error ? 'error' : 'completed'
    })
  }

  if (!user) return <div className="p-8 text-white">Loading...</div>

  return (
    <div className="min-h-screen bg-neutral-950 text-white p-8">
      <h1 className="text-3xl font-semibold">Aether</h1>
      <p className="mt-1 text-neutral-400">{user.email}</p>

      <div className="mt-8 max-w-md space-y-3">
        <input
          placeholder="Agent name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2"
        />
        <textarea
          placeholder="What should this agent do?"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          className="w-full rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2"
          rows={3}
        />
        <button
          onClick={createAgent}
          className="rounded-lg bg-white px-4 py-2 text-black font-medium"
        >
          Create Agent
        </button>
      </div>

      <div className="mt-10 space-y-3">
        {agents.map((agent) => (
          <div key={agent.id} className="rounded-xl border border-neutral-800 p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-medium">{agent.name}</h3>
              <button
                onClick={() => runAgent(agent)}
                className="rounded-lg bg-neutral-800 px-3 py-1 text-sm"
              >
                Run
              </button>
            </div>
            <p className="text-sm text-neutral-400 mt-1">{agent.goal}</p>
            {results[agent.id] && (
              <p className="mt-3 text-sm text-green-400 whitespace-pre-wrap">{results[agent.id]}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}