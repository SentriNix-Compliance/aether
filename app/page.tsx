'use client'

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase'

const FREE_LIMIT = 5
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
  'inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white transition-colors hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500'

const quietButton =
  'inline-flex h-10 shrink-0 items-center justify-center rounded-lg px-3 text-sm font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900'

const field =
  'w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-base text-neutral-900 placeholder:text-neutral-500 transition-colors focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900 sm:text-[15px]'

export default function Home() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()

  const [user, setUser] = useState<User | null>(null)
  const [agents, setAgents] = useState<Agent[]>([])
  const [runs, setRuns] = useState<Record<string, Run[]>>({})
  const [runsThisMonth, setRunsThisMonth] = useState(0)
  const [ready, setReady] = useState(false)

  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [creating, setCreating] = useState(false)
  const [runningId, setRunningId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const {
      data: { user: currentUser },
    } = await supabase.auth.getUser()

    if (!currentUser) {
      router.push('/login')
      return
    }

    const startOfMonth = new Date()
    startOfMonth.setDate(1)
    startOfMonth.setHours(0, 0, 0, 0)

    const [agentsResponse, usageResponse] = await Promise.all([
      supabase.from('agents').select('*').order('created_at', { ascending: false }),
      supabase
        .from('agent_runs')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', currentUser.id)
        .gte('created_at', startOfMonth.toISOString()),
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
  }, [supabase, router])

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
      setFormOpen(false)
      await load()
    }
    setCreating(false)
  }

  async function runAgent(agent: Agent) {
    if (!user || runningId || runsThisMonth >= FREE_LIMIT) return

    setRunningId(agent.id)
    setError(null)

    try {
      const response = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: agent.goal || 'Help the user' }),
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

  if (!user || !ready) return <LoadingScreen />

  const limitReached = runsThisMonth >= FREE_LIMIT
  const isEmpty = agents.length === 0
  const showForm = formOpen || isEmpty

  return (
    <div className="min-h-screen bg-neutral-50 font-sans text-neutral-900 scheme-light">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <Mark />
            <span className="text-[17px] font-semibold tracking-tight">Aether</span>
          </div>
          <div className="flex min-w-0 items-center gap-5 text-sm text-neutral-600">
            <Usage used={runsThisMonth} />
            <span className="hidden min-w-0 truncate border-l border-neutral-200 pl-5 sm:block">
              {user.email}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 pb-24 pt-10 sm:px-8 sm:pt-14">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
            {isEmpty ? 'Create your first agent' : 'Your agents'}
          </h1>
          {!showForm && (
            <button type="button" onClick={() => setFormOpen(true)} className={primaryButton}>
              New agent
            </button>
          )}
        </div>

        {isEmpty && (
          <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-neutral-600">
            Give it a name and a goal. Then run it whenever you need the work done, and the result is
            saved here.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-800"
          >
            <span className="min-w-0 wrap-anywhere">{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="shrink-0 font-medium underline-offset-4 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {limitReached && (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
            You’ve used all {FREE_LIMIT} free runs this month. You can run agents again on{' '}
            {nextReset()}.
          </div>
        )}

        {showForm && (
          <form
            onSubmit={createAgent}
            className="mt-8 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-7"
          >
            <label htmlFor="agent-name" className="block text-sm font-medium">
              Name
            </label>
            <input
              id="agent-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Newsletter ideas"
              autoComplete="off"
              autoFocus={formOpen}
              className={`${field} mt-2`}
            />

            <label htmlFor="agent-goal" className="mt-5 block text-sm font-medium">
              Goal
            </label>
            <textarea
              id="agent-goal"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
              rows={4}
              placeholder="Suggest three newsletter ideas for new freelancers. One line each, no jargon."
              className={`${field} mt-2 resize-y leading-relaxed`}
            />

            <div className="mt-6 flex items-center justify-end gap-2">
              {!isEmpty && (
                <button type="button" onClick={() => setFormOpen(false)} className={quietButton}>
                  Cancel
                </button>
              )}
              <button type="submit" disabled={!name.trim() || creating} className={primaryButton}>
                {creating ? 'Creating…' : 'Create agent'}
              </button>
            </div>
          </form>
        )}

        {!isEmpty && (
          <ul className="mt-8 space-y-5">
            {agents.map((agent) => (
              <AgentCard
                key={agent.id}
                agent={agent}
                runs={runs[agent.id] ?? []}
                running={runningId === agent.id}
                disabled={runningId !== null || limitReached}
                onRun={() => runAgent(agent)}
              />
            ))}
          </ul>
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
}: {
  agent: Agent
  runs: Run[]
  running: boolean
  disabled: boolean
  onRun: () => void
}) {
  const [latest, ...earlier] = runs

  return (
    <li className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-5 p-5 sm:p-7">
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold tracking-tight wrap-anywhere">{agent.name}</h2>
          <p className="mt-1.5 line-clamp-3 max-w-xl text-[15px] leading-relaxed text-neutral-600 wrap-anywhere">
            {agent.goal || 'No goal set'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRun}
          disabled={disabled}
          aria-label={running ? `${agent.name} is running` : `Run ${agent.name}`}
          className={primaryButton}
        >
          {running ? 'Running…' : 'Run'}
        </button>
      </div>

      <div aria-live="polite">
        {running && (
          <p className="flex items-center gap-3 border-t border-neutral-200 px-5 py-5 text-[15px] text-neutral-600 sm:px-7">
            <span className="size-2 animate-pulse rounded-full bg-indigo-600 motion-reduce:animate-none" />
            Working on it. This can take up to a minute.
          </p>
        )}
      </div>

      {latest && (
        <div className="border-t border-neutral-200 px-5 py-6 sm:px-7">
          <div className="mb-4 flex items-center justify-between gap-4 text-sm text-neutral-500">
            <time dateTime={latest.created_at}>{formatTime(latest.created_at)}</time>
            {latest.status !== 'error' && <CopyButton text={latest.result ?? ''} />}
          </div>
          <Result run={latest} />
        </div>
      )}

      {earlier.map((run) => (
        <details key={run.id} className="group border-t border-neutral-200">
          <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 text-sm transition-colors hover:bg-neutral-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-neutral-900 sm:px-7 [&::-webkit-details-marker]:hidden">
            <time dateTime={run.created_at} className="shrink-0 text-neutral-500">
              {formatTime(run.created_at)}
            </time>
            <span className="min-w-0 flex-1 truncate text-neutral-600 group-open:invisible">
              {run.status === 'error' ? 'Run failed' : preview(run.result ?? '')}
            </span>
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              className="size-4 shrink-0 text-neutral-500 transition-transform group-open:rotate-180 motion-reduce:transition-none"
            >
              <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <div className="px-5 pb-6 pt-1 sm:px-7">
            <Result run={run} />
          </div>
        </details>
      ))}
    </li>
  )
}

function Result({ run }: { run: Run }) {
  if (run.status === 'error') {
    return (
      <div className="text-[15px] leading-relaxed">
        <p className="font-medium text-red-800">This run failed</p>
        <p className="mt-1 text-neutral-600 wrap-anywhere">{run.result}</p>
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
      className="-my-1 rounded-md px-2 py-1 font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-neutral-900"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

function Usage({ used }: { used: number }) {
  const percent = Math.min(100, (used / FREE_LIMIT) * 100)
  return (
    <div className="flex shrink-0 items-center gap-3">
      <span aria-hidden="true" className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-neutral-200 sm:block">
        <span
          className={`block h-full rounded-full ${used >= FREE_LIMIT ? 'bg-amber-500' : 'bg-indigo-600'}`}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="tabular-nums">
        {used} / {FREE_LIMIT} runs this month
      </span>
    </div>
  )
}

function Mark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
      <circle cx="11" cy="12" r="8.5" fill="none" stroke="#a5adee" strokeWidth="2.5" />
      <path d="M11 3.5A8.5 8.5 0 0 1 19.5 12" fill="none" stroke="#3f4bd8" strokeWidth="2.5" />
      <circle cx="19.5" cy="12" r="2.75" fill="#3f4bd8" />
    </svg>
  )
}

function LoadingScreen() {
  return (
    <div role="status" className="min-h-screen bg-neutral-50 scheme-light">
      <span className="sr-only">Loading your agents</span>
      <div className="h-16 border-b border-neutral-200 bg-white" />
      <div className="mx-auto max-w-4xl animate-pulse px-5 pt-10 motion-reduce:animate-none sm:px-8 sm:pt-14">
        <div className="h-8 w-44 rounded-lg bg-neutral-200" />
        <div className="mt-8 h-40 rounded-2xl bg-neutral-200/60" />
        <div className="mt-5 h-40 rounded-2xl bg-neutral-200/60" />
      </div>
    </div>
  )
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
        <pre key={key} className="overflow-x-auto rounded-lg bg-neutral-100 p-4 font-mono text-[13px] leading-relaxed">
          <code>{code.join('\n')}</code>
        </pre>
      )
      continue
    }

    const title = line.match(heading)
    if (title) {
      blocks.push(
        <h3 key={key} className={`pt-2 font-semibold tracking-tight text-neutral-900 first:pt-0 ${title[1].length < 3 ? 'text-[17px]' : ''}`}>
          {inline(title[2])}
        </h3>
      )
      i++
      continue
    }

    if (rule.test(line)) {
      blocks.push(<hr key={key} className="border-neutral-200" />)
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
                  <th key={c} className="border-b border-neutral-300 py-2 pr-5 font-semibold text-neutral-900">
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border-b border-neutral-200 py-2 pr-5 align-top">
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
          className={`space-y-1.5 pl-5 marker:text-neutral-500 ${ordered ? 'list-decimal' : 'list-disc'}`}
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
        <blockquote key={key} className="whitespace-pre-line border-l-2 border-neutral-300 pl-4 text-neutral-600">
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
    <div className="max-w-[68ch] space-y-4 text-[15px] leading-7 text-neutral-800 wrap-anywhere">{blocks}</div>
  )
}

function inline(text: string): ReactNode[] {
  return text
    .split(/(`[^`\n]+`|\*\*[^*]+\*\*|\*[^\s*][^*\n]*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g)
    .filter(Boolean)
    .map((part, n) => {
      if (/^`[^`]+`$/.test(part)) {
        return (
          <code key={n} className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[13px]">
            {part.slice(1, -1)}
          </code>
        )
      }
      if (/^\*\*[^*]+\*\*$/.test(part)) {
        return (
          <strong key={n} className="font-semibold text-neutral-900">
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
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function nextReset() {
  const today = new Date()
  return new Date(today.getFullYear(), today.getMonth() + 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
  })
}
