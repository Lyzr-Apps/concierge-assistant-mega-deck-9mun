'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import type { AIAgentResponse } from '@/lib/aiAgent'
import {
  uploadAndTrainDocument,
  getDocuments,
  deleteDocuments,
  crawlWebsite,
  validateFile,
} from '@/lib/ragKnowledgeBase'
import type { RAGDocument } from '@/lib/ragKnowledgeBase'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import {
  FaUtensils,
  FaCar,
  FaConciergeBell,
  FaMapMarkerAlt,
  FaDatabase,
  FaStar,
  FaStarHalfAlt,
  FaPaperPlane,
  FaTimes,
  FaUpload,
  FaTrash,
  FaGlobe,
  FaCheck,
  FaClock,
  FaExclamationTriangle,
  FaUser,
  FaHotel,
  FaChevronRight,
  FaChevronLeft,
  FaSpinner,
  FaCrown,
  FaPhoneAlt,
  FaFileAlt,
  FaMicrophone,
  FaMicrophoneSlash,
  FaPhone,
  FaPhoneSlash,
} from 'react-icons/fa'

// ─── Constants ──────────────────────────────────────────────
const AGENT_ID = '698f1924ac279f2fd6a02ea3'
const VOICE_AGENT_ID = '698f22a2ac279f2fd6a02f08'
const RAG_ID = '698f1908869797813b07eb13'

// ─── Types ──────────────────────────────────────────────────
interface Recommendation {
  name: string
  type: string
  cuisine: string
  rating: string
  distance: string
  price_range: string
  description: string
}

interface BookingDetails {
  status: string
  type: string
  details: string
}

interface Escalation {
  required: boolean
  reason: string
  priority: string
}

interface ConciergeResponse {
  message: string
  request_type: string
  recommendations: Recommendation[]
  booking_details: BookingDetails | null
  escalation: Escalation | null
  suggested_actions: string[]
}

interface ChatMessage {
  id: string
  role: 'guest' | 'concierge'
  content: string
  timestamp: string
  parsedResponse?: ConciergeResponse
}

interface VoiceTranscriptEntry {
  role: 'guest' | 'agent'
  text: string
}

type VoiceCallState = 'idle' | 'connecting' | 'active' | 'ended'

// ─── Sample Data ────────────────────────────────────────────
const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-1',
    role: 'guest',
    content: 'Can you recommend some good Italian restaurants nearby?',
    timestamp: '10:30 AM',
  },
  {
    id: 'sample-2',
    role: 'concierge',
    content: '',
    timestamp: '10:31 AM',
    parsedResponse: {
      message: 'I would be delighted to recommend some excellent Italian restaurants near the hotel. Here are my top picks for you:',
      request_type: 'recommendation',
      recommendations: [
        {
          name: 'La Trattoria Bella',
          type: 'restaurant',
          cuisine: 'Italian',
          rating: '4.8',
          distance: '0.3 miles',
          price_range: '$$$',
          description: 'Authentic Tuscan cuisine with handmade pasta and an extensive wine list. Known for their truffle risotto.',
        },
        {
          name: 'Osteria del Giardino',
          type: 'restaurant',
          cuisine: 'Italian',
          rating: '4.5',
          distance: '0.5 miles',
          price_range: '$$',
          description: 'Charming garden dining with wood-fired pizza and fresh seafood. Great for a casual evening.',
        },
        {
          name: 'Ristorante Eleganza',
          type: 'restaurant',
          cuisine: 'Italian Fine Dining',
          rating: '4.9',
          distance: '0.8 miles',
          price_range: '$$$$',
          description: 'Michelin-starred fine dining with a tasting menu. Reservations required. Perfect for special occasions.',
        },
      ],
      booking_details: null,
      escalation: null,
      suggested_actions: [
        'Book a table at La Trattoria Bella',
        'Show me more restaurants',
        'Arrange transportation',
        'View the menu',
      ],
    },
  },
  {
    id: 'sample-3',
    role: 'guest',
    content: 'Please book a table at La Trattoria Bella for tonight at 8pm, party of 2.',
    timestamp: '10:33 AM',
  },
  {
    id: 'sample-4',
    role: 'concierge',
    content: '',
    timestamp: '10:34 AM',
    parsedResponse: {
      message: 'I have placed a reservation request at La Trattoria Bella for this evening. Here are the details:',
      request_type: 'reservation',
      recommendations: [],
      booking_details: {
        status: 'confirmed',
        type: 'Restaurant Reservation',
        details: 'La Trattoria Bella - Tonight at 8:00 PM, Party of 2. Confirmation #LTB-2847. A quiet corner table has been arranged for you.',
      },
      escalation: null,
      suggested_actions: [
        'Arrange car service to restaurant',
        'Request dietary accommodations',
        'Modify reservation',
        'Cancel reservation',
      ],
    },
  },
  {
    id: 'sample-5',
    role: 'guest',
    content: 'I need a luxury car to the airport tomorrow morning at 5am.',
    timestamp: '10:40 AM',
  },
  {
    id: 'sample-6',
    role: 'concierge',
    content: '',
    timestamp: '10:41 AM',
    parsedResponse: {
      message: 'I understand you need an early morning airport transfer. Given the early hour, I have escalated this to our transportation desk to ensure everything is confirmed promptly.',
      request_type: 'transportation',
      recommendations: [],
      booking_details: {
        status: 'pending',
        type: 'Airport Transfer',
        details: 'Luxury sedan to airport, departure at 5:00 AM tomorrow. Awaiting confirmation from our transport partner.',
      },
      escalation: {
        required: true,
        reason: 'Early morning luxury transfer requires manual confirmation from our partner service.',
        priority: 'high',
      },
      suggested_actions: [
        'Confirm transfer details',
        'Request wake-up call at 4:00 AM',
        'Add luggage assistance',
      ],
    },
  },
]

// ─── Helpers ────────────────────────────────────────────────

function safeParse(val: unknown): Record<string, unknown> | null {
  if (val && typeof val === 'object' && !Array.isArray(val)) return val as Record<string, unknown>
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
    } catch { /* not valid JSON */ }
  }
  return null
}

function buildConciergeResponse(res: Record<string, unknown>, fallbackMessage: string): ConciergeResponse {
  return {
    message: (res?.message as string) || fallbackMessage || '',
    request_type: (res?.request_type as string) || 'general',
    recommendations: Array.isArray(res?.recommendations) ? res.recommendations : [],
    booking_details: res?.booking_details && typeof res.booking_details === 'object'
      ? (res.booking_details as BookingDetails)
      : null,
    escalation: res?.escalation && typeof res.escalation === 'object'
      ? (res.escalation as Escalation)
      : null,
    suggested_actions: Array.isArray(res?.suggested_actions) ? res.suggested_actions : [],
  }
}

function parseAgentResponse(apiResult: AIAgentResponse): ConciergeResponse | null {
  if (!apiResult?.success) return null

  const fallbackMsg = (apiResult?.response?.message as string) ||
    (apiResult?.response?.result as Record<string, unknown>)?.text as string || ''

  // Strategy 1: Check raw_response first
  if (apiResult?.raw_response) {
    const rawParsed = safeParse(apiResult.raw_response)
    if (rawParsed) {
      const innerResponse = safeParse(rawParsed.response)
      if (innerResponse && (innerResponse.recommendations || innerResponse.request_type || innerResponse.booking_details)) {
        return buildConciergeResponse(innerResponse, fallbackMsg)
      }
      if (rawParsed.recommendations || rawParsed.request_type || rawParsed.booking_details) {
        return buildConciergeResponse(rawParsed, fallbackMsg)
      }
    }
  }

  // Strategy 2: Check response.result directly
  const result = apiResult?.response?.result
  const resParsed = safeParse(result)
  if (resParsed) {
    if (resParsed.recommendations || resParsed.request_type || resParsed.booking_details) {
      return buildConciergeResponse(resParsed, fallbackMsg)
    }
    if (typeof resParsed.text === 'string') {
      const textParsed = safeParse(resParsed.text)
      if (textParsed && (textParsed.recommendations || textParsed.request_type)) {
        return buildConciergeResponse(textParsed, fallbackMsg)
      }
    }
  }

  // Strategy 3: result is a plain string
  if (typeof result === 'string') {
    const strParsed = safeParse(result)
    if (strParsed && (strParsed.recommendations || strParsed.request_type)) {
      return buildConciergeResponse(strParsed, fallbackMsg)
    }
    return {
      message: result || fallbackMsg,
      request_type: 'general',
      recommendations: [],
      booking_details: null,
      escalation: null,
      suggested_actions: [],
    }
  }

  // Strategy 4: Fallback
  return {
    message: fallbackMsg,
    request_type: 'general',
    recommendations: [],
    booking_details: null,
    escalation: null,
    suggested_actions: [],
  }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm leading-relaxed">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function getTimestamp(): string {
  const now = new Date()
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function formatCallDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

// ─── Sub-Components ─────────────────────────────────────────

function StarRating({ rating }: { rating: string }) {
  const numRating = parseFloat(rating) || 0
  const fullStars = Math.floor(numRating)
  const hasHalf = numRating - fullStars >= 0.5
  const emptyCount = 5 - fullStars - (hasHalf ? 1 : 0)

  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: fullStars }).map((_, i) => (
        <FaStar key={`f-${i}`} className="w-3 h-3 text-accent" />
      ))}
      {hasHalf && <FaStarHalfAlt className="w-3 h-3 text-accent" />}
      {Array.from({ length: Math.max(0, emptyCount) }).map((_, i) => (
        <FaStar key={`e-${i}`} className="w-3 h-3 text-muted-foreground/25" />
      ))}
      <span className="ml-1 text-[11px] text-muted-foreground font-sans">{rating}</span>
    </div>
  )
}

function RecommendationCard({
  rec,
  onBook,
  compact,
}: {
  rec: Recommendation
  onBook?: (name: string) => void
  compact?: boolean
}) {
  return (
    <Card className="border border-border/30 shadow-sm bg-card">
      <CardContent className={compact ? 'p-3' : 'p-4'}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <h4 className={`font-semibold font-serif text-card-foreground ${compact ? 'text-sm' : 'text-base'}`}>
              {rec?.name ?? 'Unknown'}
            </h4>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              {rec?.cuisine && (
                <Badge variant="secondary" className="text-[10px] font-sans px-1.5 py-0">
                  {rec.cuisine}
                </Badge>
              )}
              {rec?.type && rec.type !== 'restaurant' && (
                <Badge variant="outline" className="text-[10px] font-sans px-1.5 py-0">
                  {rec.type}
                </Badge>
              )}
              {rec?.price_range && (
                <span className="text-xs text-accent font-semibold font-sans">{rec.price_range}</span>
              )}
            </div>
          </div>
          {rec?.rating && <StarRating rating={rec.rating} />}
        </div>
        {rec?.distance && (
          <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground font-sans">
            <FaMapMarkerAlt className="w-2.5 h-2.5" />
            {rec.distance}
          </div>
        )}
        {rec?.description && (
          <p className="mt-2 text-xs text-muted-foreground leading-relaxed">{rec.description}</p>
        )}
        {onBook && (
          <Button
            size="sm"
            className="mt-3 w-full bg-primary text-primary-foreground hover:bg-primary/90 font-sans text-xs h-8"
            onClick={() => onBook(rec?.name ?? '')}
          >
            Book Now
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

function BookingStatusCard({ booking }: { booking: BookingDetails }) {
  const statusMap: Record<string, { icon: React.ReactNode; cls: string }> = {
    confirmed: { icon: <FaCheck className="w-3.5 h-3.5" />, cls: 'text-green-700 bg-green-50 border-green-200' },
    pending: { icon: <FaClock className="w-3.5 h-3.5" />, cls: 'text-amber-700 bg-amber-50 border-amber-200' },
    escalated: { icon: <FaExclamationTriangle className="w-3.5 h-3.5" />, cls: 'text-red-700 bg-red-50 border-red-200' },
  }
  const key = booking?.status?.toLowerCase() ?? 'pending'
  const cfg = statusMap[key] ?? statusMap.pending

  return (
    <Card className={`border shadow-sm ${cfg.cls}`}>
      <CardContent className="p-3">
        <div className="flex items-center gap-2 mb-1.5">
          {cfg.icon}
          <span className="font-semibold text-sm font-serif capitalize">{booking?.status ?? 'Pending'}</span>
        </div>
        {booking?.type && <p className="text-[11px] text-muted-foreground font-sans mb-1">{booking.type}</p>}
        {booking?.details && <p className="text-xs leading-relaxed">{booking.details}</p>}
      </CardContent>
    </Card>
  )
}

function EscalationBanner({ escalation, onCallStaff }: { escalation: Escalation; onCallStaff?: () => void }) {
  if (!escalation?.required) return null
  const priorityMap: Record<string, { cls: string; label: string }> = {
    urgent: { cls: 'text-red-700 bg-red-50 border-red-300', label: 'Urgent' },
    high: { cls: 'text-amber-700 bg-amber-50 border-amber-300', label: 'High Priority' },
    normal: { cls: 'text-muted-foreground bg-muted border-border', label: 'Normal' },
  }
  const prio = escalation?.priority?.toLowerCase() ?? 'normal'
  const cfg = priorityMap[prio] ?? priorityMap.normal

  return (
    <Card className={`border shadow-sm ${cfg.cls}`}>
      <CardContent className="p-3">
        <div className="flex items-center gap-2 mb-1.5">
          <FaExclamationTriangle className="w-3.5 h-3.5" />
          <span className="font-semibold text-sm font-serif">Staff Attention Required</span>
          <Badge variant="outline" className="ml-auto text-[10px] font-sans border-current px-1.5">
            {cfg.label}
          </Badge>
        </div>
        {escalation?.reason && <p className="text-xs text-muted-foreground leading-relaxed mb-2">{escalation.reason}</p>}
        <Button
          size="sm"
          variant="outline"
          className="font-sans text-xs h-7 border-destructive text-destructive hover:bg-destructive/10"
          onClick={onCallStaff}
        >
          <FaPhoneAlt className="w-2.5 h-2.5 mr-1" />
          Call Staff
        </Button>
      </CardContent>
    </Card>
  )
}

function ChatBubble({
  msg,
  onSuggestion,
  onBook,
  onCallStaff,
}: {
  msg: ChatMessage
  onSuggestion?: (a: string) => void
  onBook?: (n: string) => void
  onCallStaff?: () => void
}) {
  const isGuest = msg.role === 'guest'
  const parsed = msg.parsedResponse

  return (
    <div className={`flex ${isGuest ? 'justify-end' : 'justify-start'} mb-4`}>
      {!isGuest && (
        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary flex items-center justify-center mr-2 mt-1">
          <FaConciergeBell className="w-3.5 h-3.5 text-primary-foreground" />
        </div>
      )}
      <div className={`max-w-[85%] flex flex-col ${isGuest ? 'items-end' : 'items-start'}`}>
        <div
          className={`rounded-2xl px-4 py-3 shadow-sm ${isGuest ? 'bg-primary text-primary-foreground rounded-br-md' : 'bg-card text-card-foreground border border-border/30 rounded-bl-md'}`}
        >
          {isGuest ? (
            <p className="text-sm font-sans">{msg.content}</p>
          ) : parsed ? (
            renderMarkdown(parsed.message)
          ) : (
            renderMarkdown(msg.content)
          )}
        </div>

        {parsed && Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0 && (
          <div className="mt-2 space-y-2 w-full">
            {parsed.recommendations.map((rec, idx) => (
              <RecommendationCard key={idx} rec={rec} onBook={onBook} compact />
            ))}
          </div>
        )}

        {parsed?.booking_details && (
          <div className="mt-2 w-full">
            <BookingStatusCard booking={parsed.booking_details} />
          </div>
        )}

        {parsed?.escalation?.required && (
          <div className="mt-2 w-full">
            <EscalationBanner escalation={parsed.escalation} onCallStaff={onCallStaff} />
          </div>
        )}

        {parsed && Array.isArray(parsed.suggested_actions) && parsed.suggested_actions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {parsed.suggested_actions.map((action, idx) => (
              <button
                key={idx}
                onClick={() => onSuggestion?.(action)}
                className="px-3 py-1.5 text-[11px] font-sans bg-secondary text-secondary-foreground rounded-full border border-border/30 hover:bg-accent hover:text-accent-foreground transition-colors duration-200 cursor-pointer"
              >
                {action}
              </button>
            ))}
          </div>
        )}

        <span className="text-[10px] text-muted-foreground mt-1 px-1 font-sans">{msg.timestamp}</span>
      </div>
      {isGuest && (
        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-secondary flex items-center justify-center ml-2 mt-1">
          <FaUser className="w-3.5 h-3.5 text-secondary-foreground" />
        </div>
      )}
    </div>
  )
}

function KnowledgeBasePanel() {
  const [documents, setDocuments] = useState<RAGDocument[]>([])
  const [loading, setLoading] = useState(false)
  const [uploadLoading, setUploadLoading] = useState(false)
  const [crawlLoading, setCrawlLoading] = useState(false)
  const [crawlUrl, setCrawlUrl] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fetchDocs = useCallback(async () => {
    setLoading(true)
    const result = await getDocuments(RAG_ID)
    if (result.success && Array.isArray(result.documents)) {
      setDocuments(result.documents)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchDocs()
  }, [fetchDocs])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const v = validateFile(file)
    if (!v.valid) {
      setErrorMsg(v.error ?? 'Invalid file type')
      return
    }
    setUploadLoading(true)
    setErrorMsg('')
    setStatusMsg('')
    const result = await uploadAndTrainDocument(RAG_ID, file)
    if (result.success) {
      setStatusMsg(`"${file.name}" uploaded and training started.`)
      await fetchDocs()
    } else {
      setErrorMsg(result.error ?? 'Upload failed')
    }
    setUploadLoading(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleDelete = async (fileName: string) => {
    setLoading(true)
    setErrorMsg('')
    const result = await deleteDocuments(RAG_ID, [fileName])
    if (result.success) {
      setStatusMsg(`"${fileName}" deleted.`)
      await fetchDocs()
    } else {
      setErrorMsg(result.error ?? 'Delete failed')
    }
    setLoading(false)
  }

  const handleCrawl = async () => {
    if (!crawlUrl.trim()) return
    setCrawlLoading(true)
    setErrorMsg('')
    setStatusMsg('')
    const result = await crawlWebsite(RAG_ID, crawlUrl.trim())
    if (result.success) {
      setStatusMsg(`Website crawled successfully.`)
      setCrawlUrl('')
      await fetchDocs()
    } else {
      setErrorMsg(result.error ?? 'Crawl failed')
    }
    setCrawlLoading(false)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-border/30">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-serif font-semibold text-foreground flex items-center gap-2">
            <FaDatabase className="w-4 h-4 text-primary" />
            Knowledge Base
          </h2>
        </div>
        <p className="text-xs text-muted-foreground font-sans mt-1">
          Manage local attractions data for the concierge agent
        </p>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-5 space-y-5 max-w-xl">
          {/* Upload */}
          <Card className="border border-border/30 shadow-sm bg-card">
            <CardContent className="p-4">
              <h3 className="text-sm font-semibold font-serif mb-1.5">Upload Documents</h3>
              <p className="text-xs text-muted-foreground font-sans mb-3">
                Upload PDF, DOCX, or TXT files with local attractions information.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={handleUpload}
                className="hidden"
              />
              <Button
                variant="outline"
                size="sm"
                className="w-full font-sans text-xs h-9"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadLoading}
              >
                {uploadLoading ? (
                  <FaSpinner className="w-3 h-3 mr-1.5 animate-spin" />
                ) : (
                  <FaUpload className="w-3 h-3 mr-1.5" />
                )}
                {uploadLoading ? 'Uploading...' : 'Choose File to Upload'}
              </Button>
            </CardContent>
          </Card>

          {/* Crawl */}
          <Card className="border border-border/30 shadow-sm bg-card">
            <CardContent className="p-4">
              <h3 className="text-sm font-semibold font-serif mb-1.5">Crawl Website</h3>
              <p className="text-xs text-muted-foreground font-sans mb-3">
                Add web content about local attractions to the knowledge base.
              </p>
              <div className="flex gap-2">
                <Input
                  value={crawlUrl}
                  onChange={(e) => setCrawlUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="text-xs font-sans h-9"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="font-sans text-xs h-9 px-3"
                  onClick={handleCrawl}
                  disabled={crawlLoading || !crawlUrl.trim()}
                >
                  {crawlLoading ? (
                    <FaSpinner className="w-3 h-3 animate-spin" />
                  ) : (
                    <FaGlobe className="w-3 h-3" />
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Status */}
          {statusMsg && (
            <div className="px-3 py-2.5 bg-green-50 border border-green-200 rounded-lg text-xs text-green-700 font-sans flex items-center gap-2">
              <FaCheck className="w-3 h-3 flex-shrink-0" />
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-sans flex items-center gap-2">
              <FaExclamationTriangle className="w-3 h-3 flex-shrink-0" />
              {errorMsg}
            </div>
          )}

          {/* Documents */}
          <div>
            <h3 className="text-sm font-semibold font-serif mb-2">Uploaded Documents</h3>
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <FaSpinner className="w-5 h-5 animate-spin text-primary" />
              </div>
            ) : documents.length === 0 ? (
              <div className="text-center py-8">
                <FaFileAlt className="w-8 h-8 text-muted-foreground/20 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground font-sans">No documents uploaded yet.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {documents.map((doc, idx) => (
                  <div
                    key={doc?.id ?? idx}
                    className="flex items-center gap-2 px-3 py-2.5 bg-secondary/40 rounded-lg border border-border/20"
                  >
                    <FaFileAlt className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                    <span className="text-xs font-sans flex-1 truncate">{doc?.fileName ?? 'Unknown'}</span>
                    <Badge variant="secondary" className="text-[10px] font-sans px-1.5 py-0">
                      {doc?.fileType ?? ''}
                    </Badge>
                    <button
                      onClick={() => doc?.fileName && handleDelete(doc.fileName)}
                      className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                    >
                      <FaTrash className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}

// ─── Voice Call Modal ───────────────────────────────────────

function VoiceCallModal({
  callState,
  transcript,
  agentThinking,
  isMuted,
  callDuration,
  onToggleMute,
  onEndCall,
}: {
  callState: VoiceCallState
  transcript: VoiceTranscriptEntry[]
  agentThinking: boolean
  isMuted: boolean
  callDuration: number
  onToggleMute: () => void
  onEndCall: () => void
}) {
  const transcriptEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [transcript, agentThinking])

  if (callState === 'idle') return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="relative w-full max-w-md mx-4 bg-card rounded-2xl shadow-2xl border border-border/30 overflow-hidden">
        {/* Header */}
        <div className="bg-primary px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary-foreground/20 flex items-center justify-center">
                <FaPhone className="w-4 h-4 text-primary-foreground" />
              </div>
              <div>
                <h3 className="text-base font-serif font-semibold text-primary-foreground">Voice Escalation</h3>
                <p className="text-xs text-primary-foreground/70 font-sans">
                  {callState === 'connecting' ? 'Connecting to staff...' : callState === 'active' ? 'Call in progress' : 'Call ended'}
                </p>
              </div>
            </div>
            {callState === 'active' && (
              <div className="flex items-center gap-1.5 bg-primary-foreground/15 rounded-full px-3 py-1">
                <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
                <span className="text-xs font-sans font-medium text-primary-foreground">{formatCallDuration(callDuration)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Connecting state */}
        {callState === 'connecting' && (
          <div className="px-6 py-12 flex flex-col items-center gap-4">
            <div className="relative w-20 h-20">
              <div className="absolute inset-0 rounded-full border-2 border-primary/30 animate-ping" />
              <div className="absolute inset-2 rounded-full border-2 border-primary/50 animate-ping" style={{ animationDelay: '0.3s' }} />
              <div className="absolute inset-4 rounded-full bg-primary/10 flex items-center justify-center">
                <FaPhone className="w-6 h-6 text-primary animate-pulse" />
              </div>
            </div>
            <p className="text-sm font-sans text-muted-foreground">Establishing secure connection...</p>
            <div className="flex items-center gap-2">
              <FaSpinner className="w-3 h-3 animate-spin text-primary" />
              <span className="text-xs font-sans text-muted-foreground">Please allow microphone access when prompted</span>
            </div>
          </div>
        )}

        {/* Active call / ended state */}
        {(callState === 'active' || callState === 'ended') && (
          <>
            {/* Microphone visualization */}
            <div className="px-6 pt-5 pb-3 flex flex-col items-center">
              <div className="relative w-16 h-16 mb-2">
                {callState === 'active' && !isMuted && (
                  <>
                    <div className="absolute inset-0 rounded-full bg-primary/10 animate-ping" />
                    <div className="absolute inset-1 rounded-full bg-primary/15 animate-pulse" />
                  </>
                )}
                <div className={`relative w-16 h-16 rounded-full flex items-center justify-center transition-colors duration-300 ${isMuted ? 'bg-muted' : 'bg-primary/10'}`}>
                  {isMuted ? (
                    <FaMicrophoneSlash className="w-6 h-6 text-muted-foreground" />
                  ) : (
                    <FaMicrophone className="w-6 h-6 text-primary" />
                  )}
                </div>
              </div>
              {isMuted && callState === 'active' && (
                <span className="text-[11px] font-sans text-muted-foreground">Microphone muted</span>
              )}
              {callState === 'ended' && (
                <span className="text-xs font-sans text-muted-foreground mt-1">Call ended</span>
              )}
            </div>

            {/* Transcript */}
            <div className="px-6 pb-3">
              <h4 className="text-[11px] font-sans font-semibold text-muted-foreground uppercase tracking-wider mb-2">Live Transcript</h4>
              <ScrollArea className="h-48 rounded-lg border border-border/30 bg-background">
                <div className="p-3 space-y-2.5">
                  {transcript.length === 0 && !agentThinking && (
                    <p className="text-xs text-muted-foreground font-sans text-center py-6">
                      {callState === 'active' ? 'Start speaking - your conversation will appear here...' : 'No transcript recorded.'}
                    </p>
                  )}
                  {transcript.map((entry, idx) => (
                    <div key={idx} className={`flex ${entry.role === 'guest' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[80%] rounded-xl px-3 py-2 ${entry.role === 'guest' ? 'bg-primary/10 text-foreground' : 'bg-secondary text-secondary-foreground'}`}>
                        <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-muted-foreground block mb-0.5">
                          {entry.role === 'guest' ? 'You' : 'Staff'}
                        </span>
                        <p className="text-xs font-sans leading-relaxed">{entry.text}</p>
                      </div>
                    </div>
                  ))}
                  {agentThinking && (
                    <div className="flex justify-start">
                      <div className="bg-secondary rounded-xl px-3 py-2">
                        <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-muted-foreground block mb-0.5">Staff</span>
                        <div className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 bg-primary/50 rounded-full animate-bounce" />
                          <span className="w-1.5 h-1.5 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }} />
                          <span className="w-1.5 h-1.5 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }} />
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={transcriptEndRef} />
                </div>
              </ScrollArea>
            </div>

            {/* Controls */}
            <div className="px-6 pb-6 pt-2 flex items-center justify-center gap-4">
              {callState === 'active' && (
                <Button
                  size="sm"
                  variant="outline"
                  className={`w-12 h-12 rounded-full p-0 transition-all duration-200 ${isMuted ? 'bg-muted border-muted-foreground/30' : 'border-border/40 hover:bg-secondary'}`}
                  onClick={onToggleMute}
                >
                  {isMuted ? (
                    <FaMicrophoneSlash className="w-5 h-5 text-muted-foreground" />
                  ) : (
                    <FaMicrophone className="w-5 h-5 text-foreground" />
                  )}
                </Button>
              )}
              <Button
                size="sm"
                className={`h-12 rounded-full px-6 font-sans text-sm font-medium transition-all duration-200 ${callState === 'active' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90 w-12 p-0' : 'bg-primary text-primary-foreground hover:bg-primary/90'}`}
                onClick={onEndCall}
              >
                {callState === 'active' ? (
                  <FaPhoneSlash className="w-5 h-5" />
                ) : (
                  'Close'
                )}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ─── Main Page ──────────────────────────────────────────────
export default function Page() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [sampleDataOn, setSampleDataOn] = useState(false)
  const [activeView, setActiveView] = useState<'chat' | 'kb'>('chat')
  const [rightPanelOpen, setRightPanelOpen] = useState(true)
  const [isVip, setIsVip] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState('')
  const chatEndRef = useRef<HTMLDivElement>(null)

  // ─── Voice call state ──────────────────────────────────
  const [voiceCallActive, setVoiceCallActive] = useState(false)
  const [voiceCallState, setVoiceCallState] = useState<VoiceCallState>('idle')
  const [voiceTranscript, setVoiceTranscript] = useState<VoiceTranscriptEntry[]>([])
  const [agentThinking, setAgentThinking] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [callDuration, setCallDuration] = useState(0)

  const isMutedRef = useRef(false)
  const wsRef = useRef<WebSocket | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const silentGainRef = useRef<GainNode | null>(null)
  const nextPlayTimeRef = useRef(0)
  const callTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const sampleRateRef = useRef(24000)

  useEffect(() => {
    setSessionId(Date.now().toString(36) + Math.random().toString(36).substring(2, 9))
  }, [])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sampleDataOn])

  // Keep isMutedRef in sync
  useEffect(() => {
    isMutedRef.current = isMuted
  }, [isMuted])

  // Call duration timer
  useEffect(() => {
    if (voiceCallState === 'active') {
      setCallDuration(0)
      callTimerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1)
      }, 1000)
    } else {
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current)
        callTimerRef.current = null
      }
    }
    return () => {
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current)
        callTimerRef.current = null
      }
    }
  }, [voiceCallState])

  // Welcome message
  useEffect(() => {
    setMessages([
      {
        id: 'welcome',
        role: 'concierge',
        content: '',
        timestamp: getTimestamp(),
        parsedResponse: {
          message: 'Welcome! I am your personal concierge. How may I assist you today? Whether you need restaurant recommendations, transportation arrangements, or any special requests, I am here to help make your stay exceptional.',
          request_type: 'general',
          recommendations: [],
          booking_details: null,
          escalation: null,
          suggested_actions: [
            'Recommend restaurants nearby',
            'Arrange airport transfer',
            'Book a spa treatment',
            'Local attractions guide',
          ],
        },
      },
    ])
  }, [])

  const displayMessages = sampleDataOn ? SAMPLE_MESSAGES : messages

  const latestParsed = (() => {
    const msgs = displayMessages
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i]?.parsedResponse) return msgs[i].parsedResponse
    }
    return null
  })()

  const sendMessage = async (text: string) => {
    if (!text.trim() || isLoading) return

    const guestMsg: ChatMessage = {
      id: Date.now().toString(),
      role: 'guest',
      content: text.trim(),
      timestamp: getTimestamp(),
    }
    setMessages((prev) => [...prev, guestMsg])
    setInputValue('')
    setIsLoading(true)
    setActiveAgentId(AGENT_ID)

    try {
      const result = await callAIAgent(text.trim(), AGENT_ID, { session_id: sessionId })
      const parsed = parseAgentResponse(result)

      const conciergeMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'concierge',
        content: parsed?.message ?? result?.response?.message ?? 'I apologize, I could not process that request.',
        timestamp: getTimestamp(),
        parsedResponse: parsed ?? undefined,
      }
      setMessages((prev) => [...prev, conciergeMsg])
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'concierge',
          content: 'I apologize for the inconvenience. I am experiencing a temporary issue. Please try again or contact the front desk for immediate assistance.',
          timestamp: getTimestamp(),
        },
      ])
    }

    setIsLoading(false)
    setActiveAgentId(null)
  }

  const handleSuggestion = (action: string) => sendMessage(action)
  const handleBook = (name: string) => sendMessage(`Please book ${name} for me`)
  const handleQuickAction = (type: string) => {
    const qm: Record<string, string> = {
      restaurants: 'Can you recommend some good restaurants nearby?',
      transportation: 'I need to arrange transportation. What options are available?',
      special: 'I have a special request for my stay.',
      local: 'What are the best local attractions and hidden gems to explore?',
    }
    setActiveView('chat')
    sendMessage(qm[type] ?? '')
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(inputValue)
    }
  }

  // ─── Voice call functions ─────────────────────────────

  const playAudioChunk = useCallback((base64Audio: string, sampleRate: number) => {
    if (!audioContextRef.current) return
    const ctx = audioContextRef.current

    // Decode base64 to PCM16 Int16Array
    const binary = atob(base64Audio)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const pcm16 = new Int16Array(bytes.buffer)

    // Convert to Float32
    const float32 = new Float32Array(pcm16.length)
    for (let i = 0; i < pcm16.length; i++) float32[i] = pcm16[i] / 32768

    // Create audio buffer
    const buffer = ctx.createBuffer(1, float32.length, sampleRate)
    buffer.copyToChannel(float32, 0)

    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)

    // Schedule sequentially to avoid garbled overlapping speech
    const now = ctx.currentTime
    const startTime = Math.max(now, nextPlayTimeRef.current)
    source.start(startTime)
    nextPlayTimeRef.current = startTime + buffer.duration
  }, [])

  const startVoiceCall = useCallback(async () => {
    setVoiceCallActive(true)
    setVoiceCallState('connecting')
    setVoiceTranscript([])
    setAgentThinking(false)
    setIsMuted(false)
    isMutedRef.current = false
    setCallDuration(0)
    nextPlayTimeRef.current = 0
    setActiveAgentId(VOICE_AGENT_ID)

    try {
      // 1. Start session
      const res = await fetch('https://voice-sip.studio.lyzr.ai/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: VOICE_AGENT_ID }),
      })

      if (!res.ok) {
        throw new Error(`Session start failed: ${res.status}`)
      }

      const data = await res.json()
      const wsUrl = data?.wsUrl
      const sampleRate = data?.audioConfig?.sampleRate ?? 24000
      sampleRateRef.current = sampleRate

      if (!wsUrl) {
        throw new Error('No wsUrl in session response')
      }

      // 2. Create AudioContext
      const audioContext = new AudioContext({ sampleRate })
      audioContextRef.current = audioContext

      // 3. Get microphone
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: { ideal: sampleRate },
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      })
      micStreamRef.current = stream

      // 4. Connect WebSocket
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        setVoiceCallState('active')

        // Set up audio capture
        const micSource = audioContext.createMediaStreamSource(stream)
        const processor = audioContext.createScriptProcessor(4096, 1, 1)

        // CRITICAL: Connect to silent gain node, NOT destination
        const silentGain = audioContext.createGain()
        silentGain.gain.value = 0
        silentGain.connect(audioContext.destination)

        micSource.connect(processor)
        processor.connect(silentGain)

        sourceNodeRef.current = micSource
        processorRef.current = processor
        silentGainRef.current = silentGain

        processor.onaudioprocess = (e) => {
          if (ws.readyState !== WebSocket.OPEN) return
          if (isMutedRef.current) return

          const float32 = e.inputBuffer.getChannelData(0)

          // Convert Float32 to PCM16
          const pcm16 = new Int16Array(float32.length)
          for (let i = 0; i < float32.length; i++) {
            const s = Math.max(-1, Math.min(1, float32[i]))
            pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF
          }

          // Convert to base64
          const uint8 = new Uint8Array(pcm16.buffer)
          let binaryStr = ''
          for (let i = 0; i < uint8.length; i++) binaryStr += String.fromCharCode(uint8[i])
          const base64 = btoa(binaryStr)

          ws.send(JSON.stringify({ type: 'audio', audio: base64, sampleRate }))
        }
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)

          if (msg.type === 'audio' && msg.audio) {
            playAudioChunk(msg.audio, sampleRateRef.current)
          } else if (msg.type === 'transcript') {
            const role = msg.role === 'user' ? 'guest' : 'agent'
            const text = msg.text || msg.content || msg.transcript || ''
            if (text) {
              setVoiceTranscript((prev) => [...prev, { role: role as 'guest' | 'agent', text }])
              setAgentThinking(false)
            }
          } else if (msg.type === 'thinking') {
            setAgentThinking(true)
          } else if (msg.type === 'clear') {
            setAgentThinking(false)
          } else if (msg.type === 'error') {
            setVoiceTranscript((prev) => [...prev, { role: 'agent', text: `Error: ${msg.message || 'An error occurred during the call.'}` }])
            endVoiceCall()
          }
        } catch {
          // Ignore non-JSON messages
        }
      }

      ws.onerror = () => {
        setVoiceTranscript((prev) => [...prev, { role: 'agent', text: 'Connection error. Please try again.' }])
        endVoiceCall()
      }

      ws.onclose = () => {
        if (voiceCallState !== 'ended') {
          setVoiceCallState('ended')
        }
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to start voice call'
      setVoiceTranscript([{ role: 'agent', text: `Could not connect: ${errorMessage}` }])
      setVoiceCallState('ended')
    }
  }, [playAudioChunk, voiceCallState])

  const endVoiceCall = useCallback(() => {
    // Close WebSocket
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }

    // Disconnect audio processing nodes
    if (processorRef.current) {
      processorRef.current.disconnect()
      processorRef.current = null
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect()
      sourceNodeRef.current = null
    }
    if (silentGainRef.current) {
      silentGainRef.current.disconnect()
      silentGainRef.current = null
    }

    // Stop microphone tracks
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop())
      micStreamRef.current = null
    }

    // Close AudioContext
    if (audioContextRef.current) {
      audioContextRef.current.close()
      audioContextRef.current = null
    }

    nextPlayTimeRef.current = 0
    setVoiceCallState('ended')
    setAgentThinking(false)
    setActiveAgentId(null)

    // Add a system message to chat about the call
    const transcriptSummary = voiceTranscript.length > 0
      ? `Voice escalation call completed (${formatCallDuration(callDuration)}). ${voiceTranscript.length} messages exchanged.`
      : 'Voice escalation call completed.'

    setMessages((prev) => [
      ...prev,
      {
        id: `voice-${Date.now()}`,
        role: 'concierge',
        content: transcriptSummary,
        timestamp: getTimestamp(),
      },
    ])

    // Reset to idle after brief delay
    setTimeout(() => {
      setVoiceCallState('idle')
      setVoiceCallActive(false)
    }, 2000)
  }, [voiceTranscript, callDuration])

  const handleCloseVoiceModal = useCallback(() => {
    if (voiceCallState === 'active' || voiceCallState === 'connecting') {
      endVoiceCall()
    } else {
      setVoiceCallState('idle')
      setVoiceCallActive(false)
    }
  }, [voiceCallState, endVoiceCall])

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev)
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close()
      if (micStreamRef.current) micStreamRef.current.getTracks().forEach((t) => t.stop())
      if (audioContextRef.current) audioContextRef.current.close()
      if (callTimerRef.current) clearInterval(callTimerRef.current)
    }
  }, [])

  const quickActions = [
    { key: 'restaurants', icon: <FaUtensils className="w-4 h-4" />, label: 'Dining' },
    { key: 'transportation', icon: <FaCar className="w-4 h-4" />, label: 'Transport' },
    { key: 'special', icon: <FaConciergeBell className="w-4 h-4" />, label: 'Requests' },
    { key: 'local', icon: <FaMapMarkerAlt className="w-4 h-4" />, label: 'Local Tips' },
  ]

  return (
    <div className="flex flex-col h-screen bg-background">
      {/* ── Voice Call Modal ──────────────────────────────── */}
      {voiceCallActive && (
        <VoiceCallModal
          callState={voiceCallState}
          transcript={voiceTranscript}
          agentThinking={agentThinking}
          isMuted={isMuted}
          callDuration={callDuration}
          onToggleMute={toggleMute}
          onEndCall={handleCloseVoiceModal}
        />
      )}

      {/* ── Header ───────────────────────────────────────── */}
      <header className="flex items-center justify-between px-4 lg:px-6 py-3 bg-card border-b border-border/30 shadow-sm flex-shrink-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center shadow-sm">
            <FaHotel className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-lg font-serif font-semibold text-foreground leading-tight">Hotel Concierge</h1>
            <p className="text-[11px] text-muted-foreground font-sans">Your personal assistant</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden sm:flex items-center gap-1.5">
            <FaUser className="w-3 h-3 text-muted-foreground" />
            <span className="text-sm font-sans text-foreground">Guest</span>
            {isVip && (
              <Badge className="bg-accent text-accent-foreground text-[10px] px-1.5 font-sans">
                <FaCrown className="w-2.5 h-2.5 mr-0.5" />
                VIP
              </Badge>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground font-sans">VIP</span>
            <Switch checked={isVip} onCheckedChange={setIsVip} className="scale-75" />
          </div>

          <Separator orientation="vertical" className="h-5 hidden sm:block" />

          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground font-sans">Sample Data</span>
            <Switch checked={sampleDataOn} onCheckedChange={setSampleDataOn} />
          </div>

          <Separator orientation="vertical" className="h-5" />

          <Button
            size="sm"
            variant="outline"
            className="font-sans text-xs border-destructive/40 text-destructive hover:bg-destructive/10 h-8"
            onClick={startVoiceCall}
            disabled={voiceCallActive}
          >
            <FaPhoneAlt className="w-3 h-3 sm:mr-1.5" />
            <span className="hidden sm:inline">Speak to Staff</span>
          </Button>
        </div>
      </header>

      {/* ── Body ─────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar */}
        <aside className="w-[72px] flex-shrink-0 bg-card border-r border-border/20 flex-col items-center py-4 gap-1 hidden md:flex">
          {quickActions.map((qa) => (
            <button
              key={qa.key}
              onClick={() => handleQuickAction(qa.key)}
              className="flex flex-col items-center gap-1 w-[58px] py-2.5 rounded-lg transition-colors duration-200 hover:bg-secondary text-foreground"
            >
              <span className="text-primary">{qa.icon}</span>
              <span className="text-[9px] font-sans font-medium leading-tight">{qa.label}</span>
            </button>
          ))}
          <Separator className="my-2 w-10" />
          <button
            onClick={() => setActiveView(activeView === 'kb' ? 'chat' : 'kb')}
            className={`flex flex-col items-center gap-1 w-[58px] py-2.5 rounded-lg transition-colors duration-200 ${activeView === 'kb' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-secondary'}`}
          >
            <FaDatabase className="w-4 h-4" />
            <span className="text-[9px] font-sans font-medium leading-tight">Data</span>
          </button>
        </aside>

        {/* Center */}
        <main className="flex-1 flex flex-col min-w-0">
          {activeView === 'kb' ? (
            <KnowledgeBasePanel />
          ) : (
            <>
              {/* Messages */}
              <ScrollArea className="flex-1">
                <div className="px-4 lg:px-6 py-4 max-w-2xl mx-auto">
                  {displayMessages.map((m) => (
                    <ChatBubble key={m.id} msg={m} onSuggestion={handleSuggestion} onBook={handleBook} onCallStaff={startVoiceCall} />
                  ))}
                  {isLoading && (
                    <div className="flex justify-start mb-4">
                      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary flex items-center justify-center mr-2">
                        <FaConciergeBell className="w-3.5 h-3.5 text-primary-foreground" />
                      </div>
                      <div className="bg-card border border-border/30 rounded-2xl rounded-bl-md px-5 py-3 shadow-sm">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 bg-primary/50 rounded-full animate-bounce" />
                          <span className="w-2 h-2 bg-primary/50 rounded-full animate-bounce [animation-delay:0.15s]" />
                          <span className="w-2 h-2 bg-primary/50 rounded-full animate-bounce [animation-delay:0.3s]" />
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>
              </ScrollArea>

              {/* Mobile quick actions */}
              <div className="flex md:hidden gap-1.5 px-3 py-2 border-t border-border/20 bg-card overflow-x-auto flex-shrink-0">
                {quickActions.map((qa) => (
                  <button
                    key={qa.key}
                    onClick={() => handleQuickAction(qa.key)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-sans bg-secondary rounded-full text-secondary-foreground whitespace-nowrap flex-shrink-0"
                  >
                    <span className="text-primary">{qa.icon}</span>
                    {qa.label}
                  </button>
                ))}
                <button
                  onClick={() => setActiveView('kb')}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-sans bg-secondary rounded-full text-secondary-foreground whitespace-nowrap flex-shrink-0"
                >
                  <FaDatabase className="w-3 h-3 text-primary" />
                  Data
                </button>
              </div>

              {/* Input */}
              <div className="border-t border-border/30 bg-card px-4 lg:px-6 py-3 flex-shrink-0">
                <div className="max-w-2xl mx-auto flex gap-2">
                  <Input
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="How can I help you today?"
                    className="flex-1 font-sans text-sm h-10 bg-background border-border/40 focus:border-primary"
                    disabled={isLoading || sampleDataOn}
                  />
                  <Button
                    onClick={() => sendMessage(inputValue)}
                    disabled={isLoading || !inputValue.trim() || sampleDataOn}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 h-10 w-10 p-0"
                  >
                    {isLoading ? <FaSpinner className="w-4 h-4 animate-spin" /> : <FaPaperPlane className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
            </>
          )}
        </main>

        {/* Right panel */}
        {activeView === 'chat' && (
          <>
            {rightPanelOpen && (
              <aside className="hidden lg:flex w-80 flex-shrink-0 flex-col border-l border-border/20 bg-card">
                <div className="px-4 py-3 border-b border-border/30 flex items-center justify-between">
                  <h2 className="text-sm font-serif font-semibold text-foreground">Details</h2>
                  <button onClick={() => setRightPanelOpen(false)} className="p-1 rounded hover:bg-secondary text-muted-foreground transition-colors">
                    <FaTimes className="w-3 h-3" />
                  </button>
                </div>

                <ScrollArea className="flex-1">
                  <div className="p-4 space-y-4">
                    {/* Escalation */}
                    {latestParsed?.escalation?.required && <EscalationBanner escalation={latestParsed.escalation} onCallStaff={startVoiceCall} />}

                    {/* Booking */}
                    {latestParsed?.booking_details && (
                      <div>
                        <h3 className="text-[11px] font-semibold font-sans text-muted-foreground uppercase tracking-wider mb-2">Booking Status</h3>
                        <BookingStatusCard booking={latestParsed.booking_details} />
                      </div>
                    )}

                    {/* Recommendations */}
                    {latestParsed && Array.isArray(latestParsed.recommendations) && latestParsed.recommendations.length > 0 && (
                      <div>
                        <h3 className="text-[11px] font-semibold font-sans text-muted-foreground uppercase tracking-wider mb-2">Recommendations</h3>
                        <div className="space-y-2">
                          {latestParsed.recommendations.map((rec, idx) => (
                            <RecommendationCard key={idx} rec={rec} onBook={handleBook} compact />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Suggested actions */}
                    {latestParsed && Array.isArray(latestParsed.suggested_actions) && latestParsed.suggested_actions.length > 0 && (
                      <div>
                        <h3 className="text-[11px] font-semibold font-sans text-muted-foreground uppercase tracking-wider mb-2">Suggested Actions</h3>
                        <div className="space-y-1.5">
                          {latestParsed.suggested_actions.map((action, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleSuggestion(action)}
                              className="w-full text-left px-3 py-2 text-xs font-sans bg-secondary/40 hover:bg-secondary rounded-lg transition-colors duration-200 flex items-center gap-2"
                            >
                              <FaChevronRight className="w-2 h-2 text-primary flex-shrink-0" />
                              {action}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Request type */}
                    {latestParsed?.request_type && latestParsed.request_type !== 'general' && (
                      <div>
                        <h3 className="text-[11px] font-semibold font-sans text-muted-foreground uppercase tracking-wider mb-2">Request Type</h3>
                        <Badge variant="secondary" className="font-sans text-xs capitalize">
                          {latestParsed.request_type.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                    )}

                    {/* Empty right panel */}
                    {!latestParsed?.booking_details &&
                      (!Array.isArray(latestParsed?.recommendations) || latestParsed.recommendations.length === 0) &&
                      !latestParsed?.escalation?.required && (
                        <div className="text-center py-10">
                          <FaConciergeBell className="w-10 h-10 text-muted-foreground/15 mx-auto mb-3" />
                          <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                            Contextual details will appear here as you interact with the concierge.
                          </p>
                        </div>
                      )}

                    {/* Agent info */}
                    <Separator className="my-2" />
                    <div>
                      <h3 className="text-[11px] font-semibold font-sans text-muted-foreground uppercase tracking-wider mb-2">Powered By</h3>
                      <div className="space-y-2">
                        <Card className="border border-border/30 shadow-sm bg-secondary/20">
                          <CardContent className="p-3">
                            <div className="flex items-center gap-2">
                              <div className={`w-2 h-2 rounded-full flex-shrink-0 ${activeAgentId === AGENT_ID ? 'bg-green-500 animate-pulse' : 'bg-green-500'}`} />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-sans font-medium text-foreground truncate">Hotel Concierge Agent</p>
                                <p className="text-[10px] text-muted-foreground font-sans">
                                  {activeAgentId === AGENT_ID ? 'Processing request...' : 'Ready'}
                                </p>
                              </div>
                              <Badge variant="outline" className="text-[9px] font-sans px-1">JSON</Badge>
                            </div>
                          </CardContent>
                        </Card>
                        <Card className="border border-border/30 shadow-sm bg-secondary/20">
                          <CardContent className="p-3">
                            <div className="flex items-center gap-2">
                              <div className={`w-2 h-2 rounded-full flex-shrink-0 ${activeAgentId === VOICE_AGENT_ID ? 'bg-green-500 animate-pulse' : 'bg-green-500'}`} />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-sans font-medium text-foreground truncate">Voice Escalation Agent</p>
                                <p className="text-[10px] text-muted-foreground font-sans">
                                  {activeAgentId === VOICE_AGENT_ID ? 'On call...' : 'Ready'}
                                </p>
                              </div>
                              <Badge variant="outline" className="text-[9px] font-sans px-1">Voice</Badge>
                            </div>
                          </CardContent>
                        </Card>
                      </div>
                    </div>
                  </div>
                </ScrollArea>
              </aside>
            )}

            {!rightPanelOpen && (
              <button
                onClick={() => setRightPanelOpen(true)}
                className="hidden lg:flex fixed right-0 top-1/2 -translate-y-1/2 z-10 w-6 h-12 bg-card border border-border/30 border-r-0 rounded-l-md items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              >
                <FaChevronLeft className="w-2.5 h-2.5" />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
