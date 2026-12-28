'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'

export default function DashboardPage() {
  const supabase = createClient()
  const [user, setUser] = useState<any>(null)
  const [agents, setAgents] = useState<any[]>([])
  const [goal, setGoal] = useState('')
  const [runningId, setRunningId] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, string | null>>({})

  useEffect(() => {
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      setUser(user)
      if (user) loadAgents(user.id)
    }
    getUser()
  }, [])

  const loadAgents = async (userId: string) => {
    const { data } = await supabase
      .from('agents')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    setAgents(data || [])
  }

  const createAgent = async () => {
    if (!goal.trim() || !user) return
    const { data, error } = await supabase
      .from('agents')
      .insert({ user_id: user.id, name: 'Agent', goal })
      .select()
      .single()
    if (!error && data) {
      setAgents(prev => [data, ...prev])
      setGoal('')
    }
  }

  const deleteAgent = async (id: string) => {
    await supabase.from('agents').delete().eq('id', id)
    setAgents(prev => prev.filter(a => a.id !== id))
  }

  const runAgent = async (agent: any) => {
    setRunningId(agent.id)
    setResults(prev => ({ ...prev, [agent.id]: null }))

    try {
      const response = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          goal: agent.goal || 'Help the user', 
          agentId: agent.id 
        })
      })

      const data = await response.json()

      if (data.error) {
        setResults(prev => ({ ...prev, [agent.id]: `Error: ${data.error}` }))
      } else {
        setResults(prev => ({ ...prev, [agent.id]: data.result }))
        
        await supabase
          .from('agent_runs')
          .insert({
            agent_id: agent.id,
            user_id: user?.id,
            result: data.result,
            goal: agent.goal
          })
      }
    } catch (error: any) {
      setResults(prev => ({ ...prev, [agent.id]: `Error: ${error.message}` }))
    }

    setRunningId(null)
  }

  return (
    <div className="min-h-screen bg-neutral-50 p-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-semibold mb-6">Agents</h1>

        <div className="bg-white rounded-2xl p-5 shadow-sm mb-6">
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="What should this agent do?"
            className="w-full border rounded-xl p-3 text-neutral-900 min-h-[80px]"
          />
          <button
            onClick={createAgent}
            className="mt-3 bg-neutral-900 text-white px-5 py-2 rounded-xl"
          >
            Create agent
          </button>
        </div>

        <div className="space-y-4">
          {agents.map((agent) => (
            <div key={agent.id} className="bg-white rounded-2xl p-5 shadow-sm">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-medium">{agent.name || 'Agent'}</div>
                  <div className="text-sm text-neutral-600 mt-1">{agent.goal}</div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => runAgent(agent)}
                    disabled={runningId === agent.id}
                    className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm"
                  >
                    {runningId === agent.id ? 'Running...' : 'Run'}
                  </button>
                  <button
                    onClick={() => deleteAgent(agent.id)}
                    className="text-neutral-400 hover:text-red-500"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {results[agent.id] && (
                <div className="mt-4 p-4 bg-neutral-50 rounded-xl text-sm whitespace-pre-wrap">
                  {results[agent.id]}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}