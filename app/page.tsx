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

  if (!user) return <div className="min-h-screen bg-[#fafbfc]" />

  return (
    <div className="min-h-screen bg-[#fafbfc]">
      <div className="max-w-2xl mx-auto px-6 py-16">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-semibold text-neutral-900 tracking-tight">Aether</h1>
            <p className="text-neutral-500 text-sm mt-0.5">{user.email}</p>
          </div>
          <div className="text-sm text-neutral-500">
            {runsThisMonth} / {FREE_LIMIT} runs this month
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-6 mb-8 shadow-sm">
          <h2 className="font-medium text-neutral-900 mb-4">New agent</h2>
          <div className="space-y-3">
            <input
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-neutral-300 rounded-lg px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            <textarea
              placeholder="What should this agent do?"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={3}
              className="w-full border border-neutral-300 rounded-lg px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
            />
            <button
              onClick={createAgent}
              className="bg-neutral-900 text-white text-sm font-medium rounded-lg px-4 py-2.5 hover:bg-neutral-800 transition"
            >
              Create agent
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {agents.map((agent) => (
            <div key={agent.id} className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="pr-4">
                  <h3 className="font-medium text-neutral-900">{agent.name}</h3>
                  <p className="text-neutral-500 text-sm mt-1">{agent.goal}</p>
                </div>
                <button
                  onClick={() => runAgent(agent)}
                  disabled={loading === agent.id || runsThisMonth >= FREE_LIMIT}
                  className="text-sm font-medium text-neutral-700 border border-neutral-300 rounded-lg px-3.5 py-1.5 hover:bg-neutral-50 transition disabled:opacity-50"
                >
                  {loading === agent.id ? 'Running…' : 'Run'}
                </button>
              </div>

              {runs[agent.id] && runs[agent.id].length > 0 && (
                <div className="mt-4 pt-4 border-t border-neutral-100 space-y-3">
                  {runs[agent.id].map((run) => (
                    <div key={run.id} className="text-sm">
                      <p className="text-neutral-400 text-xs mb-1">
                        {new Date(run.created_at).toLocaleString()}
                      </p>
                      <p className="text-neutral-700 whitespace-pre-wrap leading-relaxed">
                        {run.result}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}