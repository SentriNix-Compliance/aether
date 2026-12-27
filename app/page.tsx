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
  const [loading, setLoading] = useState<string | null>(null)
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
    if (!name.trim()) return
    const { error } = await supabase.from('agents').insert({
      user_id: user.id,
      name: name.trim(),
      goal: goal.trim()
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
    setLoading(agent.id)
    setResults(prev => ({ ...prev, [agent.id]: '' }))

    const response = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: agent.goal || 'Help the user' })
    })

    const data = await response.json()
    const result = data.result || data.error || 'No result'

    setResults(prev => ({ ...prev, [agent.id]: result }))
    setLoading(null)

    await supabase.from('agent_runs').insert({
      agent_id: agent.id,
      user_id: user.id,
      result,
      status: data.error ? 'error' : 'completed'
    })
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
        <p className="text-neutral-400">Loading...</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      <div className="max-w-3xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="text-3xl font-semibold tracking-tight">Aether</h1>
          <p className="text-neutral-400 mt-1">{user.email}</p>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 mb-10">
          <h2 className="text-lg font-medium mb-4">Create an agent</h2>
          <div className="space-y-3">
            <input
              placeholder="Agent name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-white/10"
            />
            <textarea
              placeholder="What should this agent do?"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={3}
              className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none focus:ring-2 focus:ring-white/10 resize-none"
            />
            <button
              onClick={createAgent}
              className="bg-white text-black font-medium rounded-lg px-5 py-2.5 hover:bg-neutral-200 transition"
            >
              Create agent
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {agents.length === 0 && (
            <p className="text-neutral-500 text-center py-12">No agents yet. Create your first one above.</p>
          )}
          {agents.map((agent) => (
            <div key={agent.id} className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-medium">{agent.name}</h3>
                  <p className="text-neutral-400 text-sm mt-1">{agent.goal || 'No goal set'}</p>
                </div>
                <button
                  onClick={() => runAgent(agent)}
                  disabled={loading === agent.id}
                  className="bg-neutral-800 hover:bg-neutral-700 text-white text-sm font-medium rounded-lg px-4 py-2 transition disabled:opacity-50"
                >
                  {loading === agent.id ? 'Running...' : 'Run'}
                </button>
              </div>
              {results[agent.id] && (
                <div className="mt-4 pt-4 border-t border-neutral-800">
                  <p className="text-sm text-neutral-300 whitespace-pre-wrap leading-relaxed">
                    {results[agent.id]}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}