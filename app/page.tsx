'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

const FREE_LIMIT = 5

export default function Home() {
  const [user, setUser] = useState<any>(null)
  const [agents, setAgents] = useState<any[]>([])
  const [runs, setRuns] = useState<Record<string, any[]>>({})
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [loading, setLoading] = useState<string | null>(null)
  const [runsThisMonth, setRunsThisMonth] = useState(0)
  const supabase = createClient()
  const router = useRouter()

  useEffect(() => { load() }, [])

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return router.push('/login')
    setUser(user)

    const { data: agentsData } = await supabase
      .from('agents')
      .select('*')
      .order('created_at', { ascending: false })
    setAgents(agentsData || [])

    if (agentsData && agentsData.length > 0) {
      const agentIds = agentsData.map(a => a.id)
      const { data: runsData } = await supabase
        .from('agent_runs')
        .select('*')
        .in('agent_id', agentIds)
        .order('created_at', { ascending: false })

      const grouped: Record<string, any[]> = {}
      runsData?.forEach(run => {
        if (!grouped[run.agent_id]) grouped[run.agent_id] = []
        if (grouped[run.agent_id].length < 3) {
          grouped[run.agent_id].push(run)
        }
      })
      setRuns(grouped)
    }

    const startOfMonth = new Date()
    startOfMonth.setDate(1)
    startOfMonth.setHours(0, 0, 0, 0)

    const { count } = await supabase
      .from('agent_runs')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', startOfMonth.toISOString())

    setRunsThisMonth(count || 0)
  }

  async function createAgent() {
    if (!name.trim()) return
    await supabase.from('agents').insert({
      user_id: user.id,
      name: name.trim(),
      goal: goal.trim()
    })
    setName('')
    setGoal('')
    load()
  }

  async function runAgent(agent: any) {
    if (runsThisMonth >= FREE_LIMIT) {
      alert(`You’ve used your ${FREE_LIMIT} free runs this month.`)
      return
    }

    setLoading(agent.id)
    const response = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: agent.goal || 'Help the user' })
    })
    const data = await response.json()
    const result = data.result || data.error || 'No result'

    await supabase.from('agent_runs').insert({
      agent_id: agent.id,
      user_id: user.id,
      result,
      status: data.error ? 'error' : 'completed'
    })

    setLoading(null)
    load()
  }

  if (!user) return <div className="min-h-screen bg-neutral-50" />

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Header */}
      <header className="border-b border-neutral-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center">
              <div className="w-2 h-2 bg-white rounded-full" />
            </div>
            <span className="font-semibold text-neutral-900">Aether</span>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-sm text-neutral-500">
              <span className="font-medium text-neutral-900">{runsThisMonth}</span> / {FREE_LIMIT} runs
            </div>
            <div className="text-sm text-neutral-600">{user.email}</div>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-10">
        {/* Create Agent */}
        <div className="mb-10">
          <h2 className="text-lg font-semibold text-neutral-900 mb-4">Create agent</h2>
          <div className="bg-white border border-neutral-200 rounded-xl p-5 shadow-sm">
            <div className="grid gap-4 sm:grid-cols-2">
              <input
                placeholder="Agent name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <div className="sm:col-span-2">
                <textarea
                  placeholder="What should this agent do? Be specific about the outcome you want."
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  rows={3}
                  className="w-full border border-neutral-300 rounded-lg px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
                />
              </div>
            </div>
            <div className="mt-4">
              <button
                onClick={createAgent}
                className="bg-neutral-900 text-white text-sm font-medium rounded-lg px-4 py-2.5 hover:bg-neutral-800 transition"
              >
                Create agent
              </button>
            </div>
          </div>
        </div>

        {/* Agents List */}
        <div>
          <h2 className="text-lg font-semibold text-neutral-900 mb-4">Your agents</h2>
          {agents.length === 0 ? (
            <div className="text-center py-16 text-neutral-500 border border-dashed border-neutral-300 rounded-xl">
              No agents yet. Create your first one above.
            </div>
          ) : (
            <div className="space-y-4">
              {agents.map((agent) => (
                <div key={agent.id} className="bg-white border border-neutral-200 rounded-xl shadow-sm overflow-hidden">
                  <div className="p-5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="font-medium text-neutral-900">{agent.name}</h3>
                      <p className="text-neutral-500 text-sm mt-1 line-clamp-2">{agent.goal}</p>
                    </div>
                    <button
                      onClick={() => runAgent(agent)}
                      disabled={loading === agent.id || runsThisMonth >= FREE_LIMIT}
                      className="shrink-0 text-sm font-medium bg-neutral-900 text-white rounded-lg px-4 py-2 hover:bg-neutral-800 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {loading === agent.id ? 'Running…' : 'Run'}
                    </button>
                  </div>

                  {runs[agent.id] && runs[agent.id].length > 0 && (
                    <div className="border-t border-neutral-100 bg-neutral-50/50 px-5 py-4 space-y-4">
                      {runs[agent.id].map((run) => (
                        <div key={run.id}>
                          <div className="text-xs text-neutral-400 mb-1.5">
                            {new Date(run.created_at).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit'
                            })}
                          </div>
                          <div className="text-sm text-neutral-700 whitespace-pre-wrap leading-relaxed">
                            {run.result}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}