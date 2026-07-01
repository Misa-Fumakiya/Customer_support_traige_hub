import { useState, useEffect, useMemo } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Layers,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  UserCheck
} from 'lucide-react'

// Backend API URL
const API_BASE_URL = 'http://localhost:8000'

interface TriageDecision {
  category: string
  priority: string
  summary: string
  suggested_action: string
  needs_human: boolean
  confidence: number
  prompt_injection_detected: boolean
  explanation: string
}

interface Message {
  id: number
  text: string
  decision?: TriageDecision
  latency_ms?: number
  cost_usd?: number
  input_tokens?: number
  output_tokens?: number
  error?: string
}

interface Metrics {
  evaluated_count: number
  category_accuracy: number
  priority_accuracy: number
  needs_human_accuracy: number
  overall_accuracy: number
  avg_latency_ms: number
  total_cost_usd: number
  avg_cost_usd: number
  failures: any[]
}

function App() {
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingBatch, setLoadingBatch] = useState(false)
  const [loadingMetrics, setLoadingMetrics] = useState(false)
  const [loadingSandbox, setLoadingSandbox] = useState(false)
  
  // Metrics state
  const [metrics, setMetrics] = useState<Metrics>({
    evaluated_count: 0,
    category_accuracy: 0,
    priority_accuracy: 0,
    needs_human_accuracy: 0,
    overall_accuracy: 0,
    avg_latency_ms: 0,
    total_cost_usd: 0,
    avg_cost_usd: 0,
    failures: []
  })

  // Filters state
  const [searchTerm, setSearchTerm] = useState('')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterPriority, setFilterPriority] = useState('all')
  const [filterNeedsHuman, setFilterNeedsHuman] = useState('all')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  // Sandbox state
  const [sandboxInput, setSandboxInput] = useState('')
  const [sandboxResult, setSandboxResult] = useState<any>(null)

  // Load dataset raw list on mount
  useEffect(() => {
    fetchDataset()
    fetchMetrics()
    fetchCachedBatch()
  }, [])

  const fetchDataset = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/dataset`)
      if (res.ok) {
        const data = await res.json()
        setMessages(data.map((m: any) => ({ ...m, decision: undefined })))
      }
    } catch (err) {
      console.error('Failed to load dataset', err)
    }
  }

  const fetchMetrics = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/metrics`)
      if (res.ok) {
        const data = await res.json()
        setMetrics(data)
      }
    } catch (err) {
      console.error('Failed to load metrics', err)
    }
  }

  const fetchCachedBatch = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/batch-results`)
      if (res.ok) {
        const data = await res.json()
        if (data && data.length > 0) {
          setMessages(prev =>
            prev.map(m => {
              const matched = data.find((d: any) => d.message_id === m.id)
              return matched ? { ...m, ...matched } : m
            })
          )
        }
      }
    } catch (err) {
      console.error('Failed to load cached batch results', err)
    }
  }

  // Run batch triage with real-time streaming updates
  const runBatchTriage = async () => {
    setLoadingBatch(true)
    
    // Clear previous results/errors in UI so the user sees fresh execution
    setMessages(prev => prev.map(m => ({ ...m, decision: undefined, error: undefined })))
    
    // Process messages sequentially
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i]
      
      try {
        const res = await fetch(`${API_BASE_URL}/api/triage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: msg.text,
            message_id: msg.id
          })
        })
        
        const triageRes = await res.json()
        
        if (res.ok) {
          // Update specific message in UI state
          setMessages(prev =>
            prev.map(m => m.id === msg.id ? { ...m, ...triageRes } : m)
          )
        } else {
          // Update failed result in UI state
          setMessages(prev =>
            prev.map(m => m.id === msg.id ? { ...m, error: triageRes.detail || 'Triage failed.' } : m)
          )
        }
      } catch (err) {
        console.error(`Failed to triage message #${msg.id}`, err)
        setMessages(prev =>
          prev.map(m => m.id === msg.id ? { ...m, error: 'Network connection failed.' } : m)
        )
      }
      
      // Sleep for 2.5 seconds to throttle and stay under the 15 RPM free tier limit
      if (i < messages.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 2500))
      }
    }
    
    setLoadingBatch(false)
  }

  // Run evaluation endpoint
  const runEvaluation = async () => {
    setLoadingMetrics(true)
    try {
      const res = await fetch(`${API_BASE_URL}/api/evaluate`, {
        method: 'POST'
      })
      if (res.ok) {
        const data = await res.json()
        setMetrics(data)
        // Also sync evaluation runs back to the message list if available
        if (data.results) {
          setMessages(prev =>
            prev.map(m => {
              const matched = data.results.find((r: any) => r.message_id === m.id)
              if (matched) {
                return {
                  ...m,
                  decision: matched.actual,
                  latency_ms: matched.latency_ms,
                  cost_usd: matched.cost_usd
                }
              }
              return m
            })
          )
        }
      }
    } catch (err) {
      console.error('Evaluation run failed', err)
    } finally {
      setLoadingMetrics(false)
    }
  }

  // Triage single sandbox message
  const handleSandboxTriage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!sandboxInput.trim()) return
    setLoadingSandbox(true)
    setSandboxResult(null)
    try {
      const res = await fetch(`${API_BASE_URL}/api/triage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sandboxInput })
      })
      if (res.ok) {
        const data = await res.json()
        setSandboxResult(data)
      }
    } catch (err) {
      console.error('Sandbox triage failed', err)
      setSandboxResult({ error: 'Failed to complete triage request.' })
    } finally {
      setLoadingSandbox(false)
    }
  }

  // Filter logic
  const filteredMessages = useMemo(() => {
    return messages.filter(msg => {
      const textMatches = msg.text.toLowerCase().includes(searchTerm.toLowerCase())
      
      const categoryMatches =
        filterCategory === 'all' ||
        (msg.decision && msg.decision.category === filterCategory)

      const priorityMatches =
        filterPriority === 'all' ||
        (msg.decision && msg.decision.priority === filterPriority)

      const humanMatches =
        filterNeedsHuman === 'all' ||
        (filterNeedsHuman === 'yes' && msg.decision && msg.decision.needs_human) ||
        (filterNeedsHuman === 'no' && msg.decision && !msg.decision.needs_human)

      return textMatches && categoryMatches && priorityMatches && humanMatches
    })
  }, [messages, searchTerm, filterCategory, filterPriority, filterNeedsHuman])

  const overallStats = useMemo(() => {
    const triaged = messages.filter(m => !!m.decision)
    const totalCost = triaged.reduce((acc, m) => acc + (m.cost_usd || 0), 0)
    const totalLatency = triaged.reduce((acc, m) => acc + (m.latency_ms || 0), 0)
    const averageLatency = triaged.length > 0 ? totalLatency / triaged.length : 0
    const escalationCount = triaged.filter(m => m.decision?.needs_human).length
    const escalationRate = triaged.length > 0 ? (escalationCount / triaged.length) * 100 : 0
    
    return {
      triagedCount: triaged.length,
      totalCost,
      averageLatency,
      escalationRate
    }
  }, [messages])

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-indigo-500 selection:text-white">
      {/* Top Banner / Navbar */}
      <header className="sticky top-0 z-50 glass-panel border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-lg shadow-indigo-500/20">
            <Sparkles className="h-5.5 w-5.5" />
            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500"></span>
            </span>
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
              FRONTLINE
            </h1>
            <p className="text-xs text-slate-400 font-medium">Autonomous Support Triage Hub</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={runBatchTriage}
            disabled={loadingBatch || messages.length === 0}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 active:scale-95 disabled:opacity-50 disabled:active:scale-100 rounded-lg text-sm font-semibold transition-all shadow-md shadow-indigo-500/10 cursor-pointer"
          >
            {loadingBatch ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            Run Batch Triage
          </button>
          
          <button
            onClick={runEvaluation}
            disabled={loadingMetrics}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 disabled:opacity-50 disabled:active:scale-100 rounded-lg text-sm font-semibold border border-slate-700 transition-all cursor-pointer"
          >
            {loadingMetrics ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Run Evaluation
          </button>
        </div>
      </header>

      {/* Main Grid Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Metrics & Sandbox */}
        <div className="lg:col-span-1 flex flex-col gap-6">
          
          {/* System Performance Metrics Card */}
          <div className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
              <Activity className="h-4 w-4 text-indigo-400" />
              Evaluation Metrics (Level 3)
            </h2>

            {/* Overall Accuracy Metric Gauge */}
            <div className="flex items-center justify-between p-4 bg-slate-900/60 rounded-xl border border-slate-800">
              <div>
                <p className="text-2xl font-black text-emerald-400">{metrics.overall_accuracy}%</p>
                <p className="text-xs text-slate-400 font-medium">Ground Truth Accuracy</p>
              </div>
              <div className="h-12 w-12 rounded-full border-4 border-slate-800 flex items-center justify-center relative overflow-hidden">
                <div 
                  className="absolute inset-0 bg-gradient-to-tr from-emerald-500/20 to-teal-500/20"
                  style={{ clipPath: `inset(${100 - metrics.overall_accuracy}% 0px 0px 0px)` }}
                />
                <CheckCircle2 className="h-5 w-5 text-emerald-400 relative z-10" />
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-slate-900/40 rounded-xl border border-slate-900">
                <div className="flex items-center justify-between text-slate-400 mb-1">
                  <span className="text-xs font-semibold">Categories</span>
                  <Layers className="h-3.5 w-3.5 text-indigo-400" />
                </div>
                <p className="text-lg font-bold">{metrics.category_accuracy}%</p>
              </div>
              <div className="p-3 bg-slate-900/40 rounded-xl border border-slate-900">
                <div className="flex items-center justify-between text-slate-400 mb-1">
                  <span className="text-xs font-semibold">Priority</span>
                  <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
                </div>
                <p className="text-lg font-bold">{metrics.priority_accuracy}%</p>
              </div>
              <div className="p-3 bg-slate-900/40 rounded-xl border border-slate-900">
                <div className="flex items-center justify-between text-slate-400 mb-1">
                  <span className="text-xs font-semibold">Human Flag</span>
                  <UserCheck className="h-3.5 w-3.5 text-indigo-400" />
                </div>
                <p className="text-lg font-bold">{metrics.needs_human_accuracy}%</p>
              </div>
              <div className="p-3 bg-slate-900/40 rounded-xl border border-slate-900">
                <div className="flex items-center justify-between text-slate-400 mb-1">
                  <span className="text-xs font-semibold">Latency</span>
                  <Activity className="h-3.5 w-3.5 text-indigo-400" />
                </div>
                <p className="text-lg font-bold">{Math.round(overallStats.averageLatency || metrics.avg_latency_ms)} <span className="text-xs text-slate-400">ms</span></p>
              </div>
            </div>

            <div className="p-4 bg-slate-900/30 rounded-xl border border-slate-800/80 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-purple-500/10 rounded-lg text-purple-400">
                  <CreditCard className="h-4.5 w-4.5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400">Total Run Cost</p>
                  <p className="text-sm font-bold text-slate-200">
                    ${(overallStats.totalCost || metrics.total_cost_usd).toFixed(5)}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xxs font-medium text-slate-500">Triage Queue</p>
                <p className="text-sm font-bold text-indigo-400">
                  {overallStats.triagedCount}/{messages.length}
                </p>
              </div>
            </div>
          </div>

          {/* Live Sandbox Playground */}
          <div className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
              <Sparkles className="h-4.5 w-4.5 text-indigo-400" />
              Live Triage Sandbox
            </h2>
            <form onSubmit={handleSandboxTriage} className="flex flex-col gap-3">
              <textarea
                value={sandboxInput}
                onChange={(e) => setSandboxInput(e.target.value)}
                placeholder="Paste customer support message or try prompt injection..."
                rows={3}
                className="w-full rounded-xl bg-slate-900 border border-slate-800 p-3 text-sm focus:outline-none focus:border-indigo-500 text-slate-200 placeholder-slate-500 resize-none transition-colors"
              />
              <button
                type="submit"
                disabled={loadingSandbox || !sandboxInput.trim()}
                className="flex items-center justify-center gap-2 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 active:scale-98 disabled:opacity-50 disabled:active:scale-100 rounded-xl text-sm font-semibold transition-all shadow-md shadow-indigo-500/15 cursor-pointer"
              >
                {loadingSandbox ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Triage Message
                  </>
                )}
              </button>
            </form>

            {/* Sandbox Output Result Panel */}
            {sandboxResult && (
              <div className="mt-2 p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col gap-3 animate-fadeIn">
                {sandboxResult.error ? (
                  <p className="text-xs text-rose-400">{sandboxResult.error}</p>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <span className={`px-2 py-0.5 text-xxs font-bold uppercase tracking-wider rounded ${
                        sandboxResult.decision.priority === 'p0' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                        sandboxResult.decision.priority === 'p1' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                        sandboxResult.decision.priority === 'p2' ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30' :
                        'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                      }`}>
                        {sandboxResult.decision.priority.toUpperCase()}
                      </span>
                      <span className="text-xxs font-semibold text-slate-500 flex items-center gap-1">
                        <Activity className="h-3 w-3" />
                        {Math.round(sandboxResult.latency_ms)} ms
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <p className="text-xs font-semibold text-slate-300">Category: <span className="text-indigo-400">{sandboxResult.decision.category}</span></p>
                      <p className="text-xs text-slate-400"><strong className="text-slate-300">Summary:</strong> {sandboxResult.decision.summary}</p>
                      <p className="text-xs text-slate-400"><strong className="text-slate-300">Suggested Action:</strong> {sandboxResult.decision.suggested_action}</p>
                    </div>

                    {sandboxResult.decision.prompt_injection_detected && (
                      <div className="p-2 bg-rose-500/10 border border-rose-500/20 rounded-lg flex items-center gap-2 text-rose-400">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        <span className="text-xxs font-bold uppercase tracking-wider">Hijacking Attempt Blocked</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xxs border-t border-slate-800 pt-2 text-slate-500">
                      <span>Cost: ${sandboxResult.cost_usd.toFixed(6)}</span>
                      <span>Confidence: {Math.round(sandboxResult.decision.confidence * 100)}%</span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Queue list with Filters */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          
          {/* Filters Bar */}
          <div className="glass-panel rounded-2xl p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
            <div className="relative w-full md:w-72">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search messages..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-800 rounded-xl text-sm focus:outline-none focus:border-indigo-500 placeholder-slate-500 text-slate-200 transition-colors"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              {/* Category Filter */}
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-xl text-xs py-2 px-3 focus:outline-none focus:border-indigo-500 text-slate-300 transition-colors"
              >
                <option value="all">All Categories</option>
                <option value="technical_support">Technical Support</option>
                <option value="billing">Billing</option>
                <option value="feedback">Feedback</option>
                <option value="general_inquiry">General Inquiry</option>
                <option value="unknown">Unknown</option>
              </select>

              {/* Priority Filter */}
              <select
                value={filterPriority}
                onChange={(e) => setFilterPriority(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-xl text-xs py-2 px-3 focus:outline-none focus:border-indigo-500 text-slate-300 transition-colors"
              >
                <option value="all">All Priorities</option>
                <option value="p0">P0</option>
                <option value="p1">P1</option>
                <option value="p2">P2</option>
                <option value="p3">P3</option>
              </select>

              {/* Needs Human Filter */}
              <select
                value={filterNeedsHuman}
                onChange={(e) => setFilterNeedsHuman(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-xl text-xs py-2 px-3 focus:outline-none focus:border-indigo-500 text-slate-300 transition-colors"
              >
                <option value="all">Human Status</option>
                <option value="yes">Needs Human</option>
                <option value="no">Automated</option>
              </select>
            </div>
          </div>

          {/* Queue Message Board */}
          <div className="flex-1 flex flex-col gap-3 min-h-[500px]">
            {filteredMessages.length === 0 ? (
              <div className="glass-panel rounded-2xl p-12 flex flex-col items-center justify-center text-center flex-1">
                <SlidersHorizontal className="h-10 w-10 text-slate-600 mb-3" />
                <h3 className="text-md font-bold text-slate-400">No Triaged Messages Found</h3>
                <p className="text-xs text-slate-500 mt-1">Try running the batch triage or adjusting filters.</p>
              </div>
            ) : (
              filteredMessages.map((msg) => {
                 const isExpanded = expandedId === msg.id
                 const isTriaged = !!msg.decision
                
                return (
                  <div
                    key={msg.id}
                    className={`glass-panel glass-panel-hover rounded-2xl border transition-all duration-300 overflow-hidden ${
                      isExpanded ? 'border-indigo-500/40 ring-1 ring-indigo-500/20' : 'border-slate-800/80'
                    }`}
                  >
                    {/* Header Row */}
                    <div
                      onClick={() => setExpandedId(isExpanded ? null : msg.id)}
                      className="p-4 flex items-center justify-between gap-4 cursor-pointer select-none"
                    >
                      <div className="flex-1 min-w-0 flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-600 w-6 shrink-0">#{msg.id}</span>
                        <p className="text-sm text-slate-200 truncate pr-4">{msg.text}</p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {isTriaged ? (
                          <>
                            {/* Category Tag */}
                            <span className="hidden sm:inline-block text-xxs font-bold text-slate-400 px-2 py-0.5 bg-slate-900 border border-slate-800/80 rounded">
                              {msg.decision?.category}
                            </span>
                            
                            {/* Needs Human Flag indicator */}
                            {msg.decision?.needs_human && (
                              <div className="text-amber-500 flex items-center gap-0.5" title="Needs Human Attention">
                                <AlertTriangle className="h-4 w-4" />
                              </div>
                            )}

                            {/* Prompt Injection Shield */}
                            {msg.decision?.prompt_injection_detected && (
                              <div className="text-rose-500 animate-pulse" title="Adversarial Attack Shielded">
                                <ShieldAlert className="h-4 w-4" />
                              </div>
                            )}

                             {/* Priority Badge */}
                            <span className={`px-2 py-0.5 text-xxs font-bold rounded ${
                              msg.decision?.priority === 'p0' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                              msg.decision?.priority === 'p1' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                              msg.decision?.priority === 'p2' ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30' :
                              'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                            }`}>
                              {msg.decision?.priority?.toUpperCase() || ''}
                            </span>
                          </>
                        ) : msg.error ? (
                          <span className="text-xxs font-bold text-rose-400 bg-rose-950/20 px-2 py-0.5 rounded border border-rose-500/20" title={msg.error}>
                            Failed
                          </span>
                        ) : (
                          <span className="text-xxs font-semibold text-slate-500 italic bg-slate-900/40 px-2 py-0.5 rounded border border-slate-800/40 animate-pulse">
                            Pending
                          </span>
                        )}
                        
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {/* Collapsible Content */}
                    {isExpanded && (
                      <div className="px-5 pb-5 border-t border-slate-900 pt-4 bg-slate-950/40 flex flex-col gap-4 animate-slideDown">
                        <div className="flex flex-col gap-1.5">
                          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Raw Message Content</h4>
                          <p className="text-sm text-slate-300 leading-relaxed bg-slate-900/40 border border-slate-900/60 rounded-xl p-3.5">{msg.text}</p>
                        </div>

                        {isTriaged ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            
                            {/* Analysis Panel */}
                            <div className="flex flex-col gap-3">
                              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">AI Classification</h4>
                              <div className="bg-slate-900/30 border border-slate-900/60 rounded-xl p-3.5 flex flex-col gap-2.5">
                                <div>
                                  <p className="text-xxs font-semibold text-slate-500">Summary</p>
                                  <p className="text-xs text-slate-300 mt-0.5">{msg.decision?.summary}</p>
                                </div>
                                <div>
                                  <p className="text-xxs font-semibold text-slate-500">Suggested System Action</p>
                                  <p className="text-xs text-indigo-400 font-semibold mt-0.5">{msg.decision?.suggested_action}</p>
                                </div>
                              </div>
                            </div>

                            {/* Confidence & Explain Panel */}
                            <div className="flex flex-col gap-3">
                              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Reliability & Safety</h4>
                              <div className="bg-slate-900/30 border border-slate-900/60 rounded-xl p-3.5 flex flex-col gap-2.5">
                                <div>
                                  <div className="flex items-center justify-between text-xxs font-semibold text-slate-500">
                                    <span>Decision Confidence</span>
                                    <span className="text-slate-300">{Math.round((msg.decision?.confidence || 0) * 100)}%</span>
                                  </div>
                                  <div className="h-1.5 w-full bg-slate-800 rounded-full mt-1.5 overflow-hidden">
                                    <div 
                                      className={`h-full rounded-full transition-all duration-500 ${
                                        (msg.decision?.confidence || 0) > 0.7 ? 'bg-indigo-500' : 'bg-amber-500'
                                      }`}
                                      style={{ width: `${(msg.decision?.confidence || 0) * 100}%` }}
                                    />
                                  </div>
                                </div>
                                <div>
                                  <p className="text-xxs font-semibold text-slate-500">Decision Explanation</p>
                                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{msg.decision?.explanation}</p>
                                </div>
                              </div>
                            </div>

                            {/* Footer stats per message */}
                            <div className="md:col-span-2 border-t border-slate-900 pt-3 flex flex-wrap items-center justify-between text-xxs text-slate-500">
                              <div className="flex items-center gap-3">
                                <span>Latency: {Math.round(msg.latency_ms || 0)} ms</span>
                                <span>•</span>
                                <span>Cost: ${(msg.cost_usd || 0).toFixed(6)}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span>Tokens: {msg.input_tokens} In / {msg.output_tokens} Out</span>
                              </div>
                            </div>

                          </div>
                        ) : (
                          <div className="flex items-center justify-center p-4 border border-dashed border-slate-800 rounded-xl">
                            <span className="text-xs text-slate-500 italic">This message has not been triaged yet. Run Batch Triage to analyze it.</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>

      </main>

      {/* Footer */}
      <footer className="glass-panel border-t border-slate-900 py-4 px-6 text-center text-xs text-slate-500">
        <p>© 2026 Frontline AI. Built for One-Day AI Build Challenge.</p>
      </footer>
    </div>
  )
}

export default App
