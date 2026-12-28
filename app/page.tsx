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
      
      // Save result to database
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