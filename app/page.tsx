'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'

type Message = { kind: 'error' | 'success'; text: string }

const field =
  'mt-2 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 transition-shadow placeholder:text-slate-500 focus:border-indigo-600 focus:outline-none focus:ring-3 focus:ring-indigo-600/15'

export default function LoginPage() {
  const [supabase] = useState(() => createClient())
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState<'signin' | 'signup' | null>(null)
  const [message, setMessage] = useState<Message | null>(null)

  useEffect(
    () => () => {
      setPending(null)
      setPassword('')
    },
    []
  )

  async function handleSignIn(event: FormEvent) {
    event.preventDefault()
    if (pending) return

    setPending('signin')
    setMessage(null)

    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })

    if (error) {
      setMessage({ kind: 'error', text: describe(error.message) })
      setPending(null)
      return
    }
    router.replace('/')
  }

  async function handleSignUp() {
    if (pending || !formRef.current?.reportValidity()) return

    setPending('signup')
    setMessage(null)

    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password })

    if (!error && data.session) {
      router.replace('/')
      return
    }

    setMessage(
      error
        ? { kind: 'error', text: describe(error.message) }
        : { kind: 'success', text: `Check ${email.trim()} for a link to confirm your account.` }
    )
    setPending(null)
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-linear-to-b from-indigo-200 via-indigo-50 to-white px-5 py-12 font-sans text-slate-900 scheme-light">
      <svg
        viewBox="0 0 1000 1000"
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 size-[1000px] -translate-x-1/2 -translate-y-1/2 text-indigo-500"
      >
        {[290, 390, 490].map((radius) => (
          <circle
            key={radius}
            cx="500"
            cy="500"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="1.5"
          />
        ))}
        <circle cx="775.8" cy="224.2" r="8" fill="currentColor" fillOpacity="0.45" />
      </svg>

      <div className="relative w-full max-w-[420px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <svg viewBox="0 0 48 48" aria-hidden="true" className="size-14">
            <defs>
              <linearGradient id="aether-ring" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#a5b4fc" />
                <stop offset="1" stopColor="#4338ca" />
              </linearGradient>
            </defs>
            <circle cx="23" cy="24" r="17" fill="none" stroke="url(#aether-ring)" strokeWidth="5" />
            <circle cx="40" cy="24" r="5.5" fill="#4338ca" />
          </svg>
          <h1 className="mt-5 text-3xl font-semibold tracking-[-0.03em]">Welcome to Aether</h1>
          <p className="mt-2 text-base text-slate-700">AI agents that do the work</p>
        </div>

        <form
          ref={formRef}
          onSubmit={handleSignIn}
          className="rounded-3xl border border-white bg-white p-6 shadow-xl shadow-indigo-950/10 sm:p-8"
        >
          <label htmlFor="email" className="block text-sm font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@company.com"
            autoComplete="email"
            required
            className={field}
          />

          <label htmlFor="password" className="mt-5 block text-sm font-medium">
            Password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
            className={field}
          />

          <div aria-live="polite">
            {message && (
              <p
                className={`mt-5 rounded-xl px-4 py-3 text-sm leading-relaxed wrap-anywhere ${
                  message.kind === 'error' ? 'bg-rose-100 text-rose-900' : 'bg-emerald-100 text-emerald-950'
                }`}
              >
                {message.text}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={pending !== null}
            className="mt-6 h-12 w-full rounded-xl bg-indigo-600 text-base font-semibold text-white shadow-sm shadow-indigo-900/20 transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending === 'signin' ? 'Signing in…' : 'Sign in'}
          </button>

          <p className="mt-4 flex flex-wrap items-center justify-center gap-x-1 text-sm text-slate-600">
            New to Aether?
            <button
              type="button"
              onClick={handleSignUp}
              disabled={pending !== null}
              className="rounded-md px-1.5 py-2 font-semibold text-indigo-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending === 'signup' ? 'Creating account…' : 'Create an account'}
            </button>
          </p>
        </form>
      </div>
    </main>
  )
}

function describe(message: string) {
  if (/invalid login credentials/i.test(message)) {
    return 'That email and password don’t match. Check them and try again.'
  }
  if (/email not confirmed/i.test(message)) {
    return 'Confirm your email first. Look for the link we sent when you signed up.'
  }
  return message
}
