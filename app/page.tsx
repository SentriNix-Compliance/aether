'use client'

import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase'

const FREE_LIMIT = 50
const RESULTS_SHOWN = 3

type Agent = {
  id: string
  name: string
  goal: string | null
  created_at: string
}

type Run = {
  id: string
  agent_id: string
  result: string | null
  status: string | null
  created_at: string
}

const primaryButton =
  'inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-[15px] font-semibold text-white shadow-sm shadow-indigo-900/20 transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none'

const quietButton =
  'inline-flex h-11 shrink-0 items-center justify-center rounded-xl px-4 text-[15px] font-semibold text-slate-700 transition-colors hover:bg-slate-900/5 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50'

const iconButton =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-40'

const themes = [
  { tile: 'bg-indigo-100', panel: 'bg-indigo-50', bar: 'bg-indigo-200', track: '#c7d2fe', stroke: '#4f46e5' },
  { tile: 'bg-sky-100', panel: 'bg-sky-50', bar: 'bg-sky-200', track: '#bae6fd', stroke: '#0284c7' },
  { tile: 'bg-teal-100', panel: 'bg-teal-50', bar: 'bg-teal-200', track: '#99f6e4', stroke: '#0d9488' },
  { tile: 'bg-violet-100', panel: 'bg-violet-50', bar: 'bg-violet-200', track: '#ddd6fe', stroke: '#7c3aed' },
  { tile: 'bg-fuchsia-100', panel: 'bg-fuchsia-50', bar: 'bg-fuchsia-200', track: '#f5d0fe', stroke: '#c026d3' },
]

const starters = [
  {
    name: 'Newsletter ideas',
    goal: 'Suggest three newsletter ideas for new freelancers. One line each, no jargon.',
  },
  {
    name: 'Proposal draft',
    goal: 'Draft a one-page proposal template for a freelance website project. Include scope, timeline and price.',
  },
  {
    name: 'Blog outline',
    goal: 'Outline a 900-word blog post on pricing your first client project. Give each section a clear takeaway.',
  },
]

export default function Home() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()

  const [user, setUser] = useState<User | null>(null)
  const [agents, setAgents] = useState<Agent[]>([])
  const [runs, setRuns] = useState<Record<string, Run[]>>({})
  const [runsThisMonth, setRunsThisMonth] = useState(0)
  const [ready, setReady] = useState(false)

  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [creating, setCreating] = useState(false)
  const [runningId, setRunningId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const countRuns = useCallback(
    (userId: string) => {
      const startOfMonth = new Date()
      startOfMonth.setDate(1)
      startOfMonth.setHours(0, 0, 0, 0)

      return supabase
        .from('agent_runs')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', startOfMonth.toISOString())
    },
    [supabase]
  )

  const load = useCallback(async () => {
    const {
      data: { user: currentUser },
    } = await supabase.auth.getUser()

    if (!currentUser) {
      router.push('/login')
      return
    }

    const [agentsResponse, usageResponse] = await Promise.all([
      supabase
        .from('agents')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false }),
      countRuns(currentUser.id),
    ])

    const loadedAgents = (agentsResponse.data ?? []) as Agent[]
    const grouped: Record<string, Run[]> = {}
    let failed = Boolean(agentsResponse.error || usageResponse.error)

    if (loadedAgents.length > 0) {
      const runsResponse = await supabase
        .from('agent_runs')
        .select('*')
        .in(
          'agent_id',
          loadedAgents.map((agent) => agent.id)
        )
        .order('created_at', { ascending: false })

      failed = failed || Boolean(runsResponse.error)

      for (const run of (runsResponse.data ?? []) as Run[]) {
        const list = (grouped[run.agent_id] ??= [])
        if (list.length < RESULTS_SHOWN) list.push(run)
      }
    }

    setUser(currentUser)
    if (failed) {
      setError('Some of your data didn’t load. Refresh the page to try again.')
    } else {
      setAgents(loadedAgents)
      setRuns(grouped)
      setRunsThisMonth(usageResponse.count ?? 0)
    }
    setReady(true)
  }, [supabase, router, countRuns])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  async function createAgent(event: FormEvent) {
    event.preventDefault()
    if (!user || !name.trim() || creating) return

    setCreating(true)
    setError(null)

    const { error: insertError } = await supabase.from('agents').insert({
      user_id: user.id,
      name: name.trim(),
      goal: goal.trim(),
    })

    if (insertError) {
      setError(`The agent wasn’t created. ${insertError.message}`)
    } else {
      setName('')
      setGoal('')
      await load()
    }
    setCreating(false)
  }

  async function runAgent(agent: Agent) {
    if (!user || runningId || runsThisMonth >= FREE_LIMIT) return

    setRunningId(agent.id)
    setError(null)

    try {
      const { count } = await countRuns(user.id)
      if (count !== null && count >= FREE_LIMIT) {
        setRunsThisMonth(count)
        return
      }

      const response = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body: JSON.stringify({ goal: agent.goal || 'Help the user', agentId: agent.id }),
      })
      const data: { result?: string; error?: string } = await response.json()

      const { error: insertError } = await supabase.from('agent_runs').insert({
        agent_id: agent.id,
        user_id: user.id,
        result: data.result || data.error || 'No result',
        status: data.error ? 'error' : 'completed',
      })

      if (insertError) {
        setError(`${agent.name} finished, but the result wasn’t saved. ${insertError.message}`)
      } else {
        await load()
      }
    } catch {
      setError(`${agent.name} couldn’t run. Check your connection and try again.`)
    } finally {
      setRunningId(null)
    }
  }

  async function updateAgent(agent: Agent, nextName: string, nextGoal: string) {
    if (!user) return false
    setError(null)

    const { data, error: updateError } = await supabase
      .from('agents')
      .update({ name: nextName, goal: nextGoal })
      .eq('id', agent.id)
      .eq('user_id', user.id)
      .select('id')

    if (updateError || !data?.length) {
      setError(`Your changes to ${agent.name} weren’t saved. ${updateError?.message ?? 'Refresh the page and try again.'}`)
      return false
    }

    await load()
    return true
  }

  async function deleteAgent(agent: Agent) {
    if (!user) return false
    setError(null)

    const remove = () =>
      supabase.from('agents').delete().eq('id', agent.id).eq('user_id', user.id).select('id')

    let response = await remove()

    if (response.error?.code === '23503') {
      await supabase.from('agent_runs').delete().eq('agent_id', agent.id).eq('user_id', user.id)
      response = await remove()
    }

    if (response.error || !response.data?.length) {
      setError(`${agent.name} wasn’t deleted. ${response.error?.message ?? 'Refresh the page and try again.'}`)
      return false
    }

    await load()
    return true
  }

  if (!user || !ready) return <LoadingScreen />

  const limitReached = runsThisMonth >= FREE_LIMIT
  const isEmpty = agents.length === 0

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 scheme-light">
      <div className="relative overflow-hidden bg-linear-to-br from-indigo-200 via-indigo-100 to-sky-100 pb-32">
        <Orbits />

        <header className="relative mx-auto flex h-20 max-w-5xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <Mark />
            <span className="text-xl font-semibold tracking-tight">Aether</span>
          </div>
          <span className="min-w-0 truncate text-sm font-medium text-slate-700">{user.email}</span>
        </header>

        <div className="relative mx-auto flex max-w-5xl flex-col gap-8 px-5 pb-10 pt-6 sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:pt-10">
          <div>
            <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.035em] text-balance sm:text-[56px]">
              {isEmpty ? 'Create your first agent' : 'What needs doing?'}
            </h1>
            <p className="mt-4 max-w-md text-[17px] leading-relaxed text-slate-700">
              Give an agent a goal, run it, and its results are saved here.
            </p>
          </div>
          <Usage used={runsThisMonth} />
        </div>
      </div>

      <main className="relative mx-auto -mt-32 max-w-5xl px-5 pb-24 sm:px-8">
        <form
          onSubmit={createAgent}
          className="rounded-3xl border border-white bg-white p-5 shadow-xl shadow-indigo-950/10 transition-shadow focus-within:shadow-2xl focus-within:shadow-indigo-950/15 sm:p-7"
        >
          <div className="flex items-center gap-4">
            <AgentIcon name={name.trim()} />
            <div className="min-w-0 flex-1">
              <label htmlFor="agent-name" className="sr-only">
                Agent name
              </label>
              <input
                id="agent-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Name your agent"
                autoComplete="off"
                className="w-full border-b-2 border-slate-200 bg-transparent py-2 text-xl font-semibold tracking-tight placeholder:font-medium placeholder:text-slate-500 transition-colors focus:border-indigo-600 focus:outline-none sm:text-2xl"
              />
            </div>
          </div>

          <label htmlFor="agent-goal" className="sr-only">
            Goal
          </label>
          <textarea
            id="agent-goal"
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            rows={3}
            placeholder="Describe its goal, and what a good result looks like."
            className="mt-5 w-full resize-y rounded-2xl border border-transparent bg-slate-100 px-4 py-3.5 text-base leading-relaxed placeholder:text-slate-600 transition-colors focus:border-indigo-600 focus:bg-white focus:outline-none"
          />

          <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm text-slate-600">Try</span>
              {starters.map((starter) => (
                <button
                  key={starter.name}
                  type="button"
                  onClick={() => {
                    setName(starter.name)
                    setGoal(starter.goal)
                  }}
                  className="h-9 rounded-full border border-slate-200 px-3.5 text-sm font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  {starter.name}
                </button>
              ))}
            </div>
            <button type="submit" disabled={!name.trim() || creating} className={primaryButton}>
              {creating ? 'Creating…' : 'Create agent'}
            </button>
          </div>
        </form>

        {error && (
          <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-5">
            <div
              role="alert"
              className="pointer-events-auto flex w-full max-w-xl items-start justify-between gap-4 rounded-2xl bg-rose-900 px-5 py-4 text-[15px] leading-relaxed text-white shadow-xl shadow-slate-900/20"
            >
              <span className="min-w-0 wrap-anywhere">{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="shrink-0 rounded font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {limitReached && (
          <div className="mt-6 rounded-2xl bg-amber-100 px-5 py-4 text-[15px] leading-relaxed text-amber-950">
            You’ve used all {FREE_LIMIT} free runs this month. You can run agents again on{' '}
            <span className="font-semibold">{nextReset()}</span>.
          </div>
        )}

        {!isEmpty && (
          <section className="mt-14">
            <h2 className="text-2xl font-semibold tracking-tight">Your agents</h2>
            <ul className="mt-5 space-y-6">
              {agents.map((agent) => (
                <AgentCard
                  key={agent.id}
                  agent={agent}
                  runs={runs[agent.id] ?? []}
                  running={runningId === agent.id}
                  disabled={runningId !== null || limitReached}
                  onRun={() => runAgent(agent)}
                  onSave={(nextName, nextGoal) => updateAgent(agent, nextName, nextGoal)}
                  onDelete={() => deleteAgent(agent)}
                />
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  )
}

function AgentCard({
  agent,
  runs,
  running,
  disabled,
  onRun,
  onSave,
  onDelete,
}: {
  agent: Agent
  runs: Run[]
  running: boolean
  disabled: boolean
  onRun: () => void
  onSave: (name: string, goal: string) => Promise<boolean>
  onDelete: () => Promise<boolean>
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view')
  const [deleting, setDeleting] = useState(false)
  const [latest, ...earlier] = runs
  const theme = themeFor(agent.name)

  async function confirmDelete() {
    setDeleting(true)
    const deleted = await onDelete()
    if (!deleted) setDeleting(false)
  }

  return (
    <li className="rounded-3xl border border-slate-200 bg-white p-3 shadow-sm shadow-indigo-950/5">
      {mode === 'edit' ? (
        <EditForm agent={agent} onSave={onSave} onClose={() => setMode('view')} />
      ) : (
        <div className="flex flex-wrap items-start gap-4 p-3 sm:flex-nowrap sm:p-4">
          <AgentIcon name={agent.name} running={running} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-xl font-semibold tracking-tight wrap-anywhere">{agent.name}</h3>
              <Status running={running} latest={latest} />
            </div>
            <p className="mt-1.5 line-clamp-3 max-w-2xl text-[15px] leading-relaxed text-slate-600 wrap-anywhere">
              {agent.goal || 'No goal set'}
            </p>
          </div>
          <div className="flex w-full items-center gap-1 sm:w-auto">
            <button
              type="button"
              onClick={() => setMode('edit')}
              disabled={running || deleting}
              aria-label={`Edit ${agent.name}`}
              title="Edit"
              className={`${iconButton} hover:bg-slate-100 hover:text-slate-900`}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5">
                <path d="m12.8 4.2 3 3M4 16l.7-3.4 8.7-8.7a1.4 1.4 0 0 1 2 0l.7.7a1.4 1.4 0 0 1 0 2l-8.7 8.7L4 16Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setMode('delete')}
              disabled={running || deleting}
              aria-label={`Delete ${agent.name}`}
              title="Delete"
              className={`${iconButton} hover:bg-rose-100 hover:text-rose-800`}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5">
                <path d="M4 5.5h12M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5.5 5.5l.6 9.6a1.5 1.5 0 0 0 1.5 1.4h4.8a1.5 1.5 0 0 0 1.5-1.4l.6-9.6M8.5 9v4M11.5 9v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={onRun}
              disabled={disabled || mode === 'delete'}
              aria-label={running ? `${agent.name} is running` : `Run ${agent.name}`}
              className={`${primaryButton} ml-2 flex-1 sm:flex-none`}
            >
              {!running && (
                <svg viewBox="0 0 12 12" aria-hidden="true" className="size-3">
                  <path d="M2.5 1.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L3.4.7a.6.6 0 0 0-.9.5Z" fill="currentColor" />
                </svg>
              )}
              {running ? 'Running…' : 'Run'}
            </button>
          </div>
        </div>
      )}

      {mode === 'delete' && (
        <div
          role="alertdialog"
          aria-label={`Delete ${agent.name}`}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !deleting) setMode('view')
          }}
          className="mt-2 flex flex-col gap-4 rounded-2xl bg-rose-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
        >
          <p className="text-[15px] leading-relaxed text-rose-950">
            <span className="block font-semibold wrap-anywhere">Delete {agent.name}?</span>
            You’ll lose the agent and its saved results. This can’t be undone.
          </p>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              autoFocus
              onClick={() => setMode('view')}
              disabled={deleting}
              className={quietButton}
            >
              Keep it
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={deleting}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-rose-700 px-5 text-[15px] font-semibold text-white transition-colors hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {deleting ? 'Deleting…' : 'Delete agent'}
            </button>
          </div>
        </div>
      )}

      {running && (
        <div className={`mt-2 rounded-2xl p-5 sm:p-6 ${theme.panel}`}>
          <p role="status" className="text-[15px] font-medium text-slate-800">
            Working on it. This can take up to a minute.
          </p>
          <div aria-hidden="true" className="mt-5 animate-pulse space-y-3 motion-reduce:animate-none">
            <div className={`h-3 w-11/12 max-w-xl rounded-full ${theme.bar}`} />
            <div className={`h-3 w-4/5 max-w-lg rounded-full ${theme.bar}`} />
            <div className={`h-3 w-1/2 max-w-xs rounded-full ${theme.bar}`} />
          </div>
        </div>
      )}

      {latest && !running && (
        <div className={`mt-2 rounded-2xl p-5 sm:p-6 ${latest.status === 'error' ? 'bg-rose-50' : theme.panel}`}>
          <div className="mb-4 flex items-center justify-between gap-4 text-sm">
            <span className="text-slate-600">
              <span className="font-semibold text-slate-900">Latest result</span>
              <time dateTime={latest.created_at} className="ml-2.5">
                {formatTime(latest.created_at)}
              </time>
            </span>
            {latest.status !== 'error' && <CopyButton text={latest.result ?? ''} />}
          </div>
          <Result run={latest} />
        </div>
      )}

      {earlier.length > 0 && (
        <div className="mt-2">
          {earlier.map((run) => (
            <details key={run.id} className="group rounded-2xl open:bg-slate-50">
              <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3.5 text-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 sm:px-6 [&::-webkit-details-marker]:hidden">
                <span
                  aria-hidden="true"
                  className={`size-2 shrink-0 rounded-full ${run.status === 'error' ? 'bg-rose-500' : 'bg-emerald-500'}`}
                />
                <time dateTime={run.created_at} className="shrink-0 font-medium text-slate-700">
                  {formatTime(run.created_at)}
                </time>
                <span className="min-w-0 flex-1 truncate text-slate-600 group-open:invisible">
                  {run.status === 'error' ? 'Run failed' : preview(run.result ?? '')}
                </span>
                <svg
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                  className="size-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                >
                  <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </summary>
              <div className="px-4 pb-6 pt-2 sm:px-6">
                <Result run={run} />
              </div>
            </details>
          ))}
        </div>
      )}
    </li>
  )
}

function EditForm({
  agent,
  onSave,
  onClose,
}: {
  agent: Agent
  onSave: (name: string, goal: string) => Promise<boolean>
  onClose: () => void
}) {
  const [name, setName] = useState(agent.name)
  const [goal, setGoal] = useState(agent.goal ?? '')
  const [saving, setSaving] = useState(false)

  const changed = name.trim() !== agent.name || goal.trim() !== (agent.goal ?? '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || saving) return
    if (!changed) {
      onClose()
      return
    }

    setSaving(true)
    const saved = await onSave(name.trim(), goal.trim())
    if (saved) onClose()
    else setSaving(false)
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && !saving) onClose()
  }

  return (
    <form onSubmit={submit} onKeyDown={closeOnEscape} className="p-3 sm:p-4">
      <div className="flex items-center gap-4">
        <AgentIcon name={name.trim()} />
        <div className="min-w-0 flex-1">
          <label htmlFor={`name-${agent.id}`} className="sr-only">
            Agent name
          </label>
          <input
            id={`name-${agent.id}`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            autoComplete="off"
            placeholder="Agent name"
            className="w-full border-b-2 border-slate-200 bg-transparent py-1.5 text-xl font-semibold tracking-tight placeholder:font-medium placeholder:text-slate-500 transition-colors focus:border-indigo-600 focus:outline-none"
          />
        </div>
      </div>

      <label htmlFor={`goal-${agent.id}`} className="sr-only">
        Goal
      </label>
      <textarea
        id={`goal-${agent.id}`}
        value={goal}
        onChange={(event) => setGoal(event.target.value)}
        rows={4}
        placeholder="Describe its goal, and what a good result looks like."
        className="mt-4 w-full resize-y rounded-2xl border border-transparent bg-slate-100 px-4 py-3.5 text-base leading-relaxed placeholder:text-slate-600 transition-colors focus:border-indigo-600 focus:bg-white focus:outline-none"
      />

      <div className="mt-3 flex items-center justify-end gap-1">
        <button type="button" onClick={onClose} disabled={saving} className={quietButton}>
          Cancel
        </button>
        <button type="submit" disabled={!name.trim() || saving} className={primaryButton}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}

function Status({ running, latest }: { running: boolean; latest?: Run }) {
  const [label, dot, text] = running
    ? ['Running', 'bg-indigo-600 animate-pulse motion-reduce:animate-none', 'text-indigo-700']
    : !latest
      ? ['Ready to run', 'bg-slate-400', 'text-slate-600']
      : latest.status === 'error'
        ? ['Last run failed', 'bg-rose-500', 'text-rose-700']
        : ['Completed', 'bg-emerald-500', 'text-emerald-700']

  return (
    <span className={`inline-flex items-center gap-2 text-sm font-medium ${text}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
      {label}
    </span>
  )
}

function AgentIcon({ name, running = false }: { name: string; running?: boolean }) {
  const theme = themeFor(name)
  const seed = hash(name)
  const outer = seed % 360
  const inner = (seed >> 4) % 360

  return (
    <span className={`flex size-13 shrink-0 items-center justify-center rounded-2xl ${theme.tile}`}>
      <svg
        viewBox="0 0 32 32"
        aria-hidden="true"
        className={`size-9 ${running ? 'animate-spin [animation-duration:2.5s] motion-reduce:animate-none' : ''}`}
      >
        <circle cx="16" cy="16" r="12" fill="none" stroke={theme.track} strokeWidth="2.5" />
        <g transform={`rotate(${outer} 16 16)`}>
          <path d="M16 4a12 12 0 0 1 12 12" fill="none" stroke={theme.stroke} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="28" cy="16" r="3" fill={theme.stroke} />
        </g>
        <path
          d="M16 10a6 6 0 1 1-6 6"
          fill="none"
          stroke={theme.stroke}
          strokeWidth="2.5"
          strokeLinecap="round"
          transform={`rotate(${inner} 16 16)`}
        />
      </svg>
    </span>
  )
}

function Usage({ used }: { used: number }) {
  const full = used >= FREE_LIMIT
  const radius = 34
  const slot = (2 * Math.PI * radius) / FREE_LIMIT
  const gap = 11

  return (
    <div className="flex shrink-0 items-center gap-5 self-start rounded-3xl bg-white/70 py-4 pl-4 pr-7 sm:self-auto">
      <div className="relative size-21">
        <svg viewBox="0 0 84 84" aria-hidden="true" className="size-full -rotate-90">
          {Array.from({ length: FREE_LIMIT }, (_, n) => (
            <circle
              key={n}
              cx="42"
              cy="42"
              r={radius}
              fill="none"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${slot - gap} ${2 * Math.PI * radius}`}
              strokeDashoffset={-(n * slot + gap / 2)}
              className={`transition-colors duration-500 ${n < used ? (full ? 'stroke-amber-500' : 'stroke-indigo-600') : 'stroke-indigo-200'}`}
            />
          ))}
        </svg>
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-2xl font-semibold tabular-nums tracking-tight">
          {Math.max(0, FREE_LIMIT - used)}
        </span>
      </div>
      <div>
        <p className="text-[17px] font-semibold tracking-tight">
          {!full && <span className="sr-only">{FREE_LIMIT - used} </span>}
          {full ? 'No runs left' : used === FREE_LIMIT - 1 ? 'run left' : 'runs left'}
        </p>
        <p className="mt-0.5 text-sm tabular-nums text-slate-700">
          {used} / {FREE_LIMIT} runs this month
        </p>
      </div>
    </div>
  )
}

function Result({ run }: { run: Run }) {
  if (run.status === 'error') {
    return (
      <div className="text-[15px] leading-relaxed">
        <p className="font-semibold text-rose-800">This run failed</p>
        <p className="mt-1 text-slate-700 wrap-anywhere">{run.result}</p>
      </div>
    )
  }
  return <Markdown text={run.result ?? ''} />
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="-my-1 rounded-md px-2 py-1 font-medium text-slate-600 transition-colors hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

function Orbits() {
  return (
    <svg
      viewBox="0 0 800 800"
      aria-hidden="true"
      className="pointer-events-none absolute -right-52 -top-72 size-[800px] text-indigo-500"
    >
      {[150, 235, 320, 398].map((r) => (
        <circle key={r} cx="400" cy="400" r={r} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1.5" />
      ))}
      <circle cx="173.7" cy="626.3" r="9" fill="currentColor" fillOpacity="0.45" />
      <circle cx="282.5" cy="603.5" r="6" fill="currentColor" fillOpacity="0.35" />
    </svg>
  )
}

function Mark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7">
      <circle cx="11" cy="12" r="8.5" fill="none" stroke="#8f99ec" strokeWidth="2.5" />
      <path d="M11 3.5A8.5 8.5 0 0 1 19.5 12" fill="none" stroke="#3f4bd8" strokeWidth="2.5" />
      <circle cx="19.5" cy="12" r="2.75" fill="#3f4bd8" />
    </svg>
  )
}

function LoadingScreen() {
  return (
    <div role="status" className="min-h-screen bg-slate-50 scheme-light">
      <span className="sr-only">Loading your agents</span>
      <div className="h-96 bg-linear-to-br from-indigo-200 via-indigo-100 to-sky-100" />
      <div className="mx-auto -mt-32 max-w-5xl px-5 sm:px-8">
        <div className="h-64 rounded-3xl bg-white shadow-xl shadow-indigo-950/10" />
        <div className="mt-14 h-48 animate-pulse rounded-3xl bg-slate-200/70 motion-reduce:animate-none" />
      </div>
    </div>
  )
}

function hash(value: string) {
  let total = 0
  for (const char of value.toLowerCase()) total = (total * 31 + char.charCodeAt(0)) >>> 0
  return total
}

function themeFor(name: string) {
  return themes[hash(name) % themes.length]
}

function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  const bullet = /^\s*[-*•]\s+/
  const numbered = /^\s*(\d+)[.)]\s+/
  const heading = /^(#{1,6})\s+(.*)$/
  const rule = /^\s*([-*_])(\s*\1){2,}\s*$/
  const divider = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim())
  const isTable = (at: number) => lines[at].includes('|') && divider.test(lines[at + 1] ?? '')
  const startsBlock = (at: number) =>
    !lines[at].trim() ||
    lines[at].startsWith('```') ||
    heading.test(lines[at]) ||
    rule.test(lines[at]) ||
    bullet.test(lines[at]) ||
    numbered.test(lines[at]) ||
    lines[at].startsWith('>') ||
    isTable(at)

  while (i < lines.length) {
    const line = lines[i]
    const key = i

    if (!line.trim()) {
      i++
      continue
    }

    if (line.startsWith('```')) {
      const code: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++])
      i++
      blocks.push(
        <pre key={key} className="overflow-x-auto rounded-lg bg-white/80 p-4 font-mono text-[13px] leading-relaxed">
          <code>{code.join('\n')}</code>
        </pre>
      )
      continue
    }

    const title = line.match(heading)
    if (title) {
      blocks.push(
        <h3 key={key} className={`pt-2 font-semibold tracking-tight text-slate-900 first:pt-0 ${title[1].length < 3 ? 'text-[17px]' : ''}`}>
          {inline(title[2])}
        </h3>
      )
      i++
      continue
    }

    if (rule.test(line)) {
      blocks.push(<hr key={key} className="border-slate-900/10" />)
      i++
      continue
    }

    if (isTable(i)) {
      const head = cells(line)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].includes('|')) rows.push(cells(lines[i++]))
      blocks.push(
        <div key={key} className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {head.map((cell, c) => (
                  <th key={c} className="border-b border-slate-900/20 py-2 pr-5 font-semibold text-slate-900">
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border-b border-slate-900/10 py-2 pr-5 align-top">
                      {inline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    const ordered = numbered.test(line)
    if (ordered || bullet.test(line)) {
      const marker = ordered ? numbered : bullet
      const start = Number(line.match(numbered)?.[1] ?? 1)
      const items: { text: string; nested: boolean }[] = []
      while (i < lines.length) {
        const current = lines[i]
        if (marker.test(current) || (items.length > 0 && /^\s+/.test(current) && (bullet.test(current) || numbered.test(current)))) {
          items.push({
            text: current.replace(bullet, '').replace(numbered, ''),
            nested: items.length > 0 && /^\s{2,}/.test(current),
          })
        } else if (items.length > 0 && /^\s{2,}\S/.test(current)) {
          items[items.length - 1].text += ` ${current.trim()}`
        } else if (!current.trim() && i + 1 < lines.length && marker.test(lines[i + 1])) {
          i++
          continue
        } else {
          break
        }
        i++
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(
        <List
          key={key}
          start={ordered ? start : undefined}
          className={`space-y-1.5 pl-5 marker:text-slate-500 ${ordered ? 'list-decimal' : 'list-disc'}`}
        >
          {items.map((item, n) => (
            <li key={n} className={`pl-1 ${item.nested ? 'ml-5 list-disc' : ''}`} {...(ordered && !item.nested ? { value: start + items.slice(0, n).filter((other) => !other.nested).length } : {})}>
              {inline(item.text)}
            </li>
          ))}
        </List>
      )
      continue
    }

    if (line.startsWith('>')) {
      const quote: string[] = []
      while (i < lines.length && lines[i].startsWith('>')) quote.push(lines[i++].replace(/^>\s?/, ''))
      blocks.push(
        <blockquote key={key} className="whitespace-pre-line border-l-2 border-slate-900/20 pl-4 text-slate-600">
          {inline(quote.join('\n'))}
        </blockquote>
      )
      continue
    }

    const paragraph = [lines[i++]]
    while (i < lines.length && !startsBlock(i)) paragraph.push(lines[i++])
    blocks.push(
      <p key={key} className="whitespace-pre-line">
        {inline(paragraph.join('\n'))}
      </p>
    )
  }

  return (
    <div className="max-w-[68ch] space-y-4 text-[15px] leading-7 text-slate-800 wrap-anywhere">{blocks}</div>
  )
}

function inline(text: string): ReactNode[] {
  return text
    .split(/(`[^`\n]+`|\*\*[^*]+\*\*|\*[^\s*][^*\n]*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g)
    .filter(Boolean)
    .map((part, n) => {
      if (/^`[^`]+`$/.test(part)) {
        return (
          <code key={n} className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[13px]">
            {part.slice(1, -1)}
          </code>
        )
      }
      if (/^\*\*[^*]+\*\*$/.test(part)) {
        return (
          <strong key={n} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        )
      }
      if (/^\*[^*]+\*$/.test(part)) return <em key={n}>{part.slice(1, -1)}</em>
      const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
      if (link) {
        return (
          <a key={n} href={link[2]} target="_blank" rel="noopener noreferrer" className="text-indigo-700 underline underline-offset-2">
            {link[1]}
          </a>
        )
      }
      return part
    })
}

function preview(text: string) {
  return text
    .replace(/```[^\n]*/g, '')
    .replace(/^\s*(#{1,6}|>|[-*•]|\d+[.)])\s+/gm, '')
    .replace(/[*`|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}

function formatTime(value: string) {
  const date = new Date(value)
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)

  if (date.toDateString() === new Date().toDateString()) return `Today, ${time}`
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`
  return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`
}

function nextReset() {
  const today = new Date()
  return new Date(today.getFullYear(), today.getMonth() + 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
  })
}
