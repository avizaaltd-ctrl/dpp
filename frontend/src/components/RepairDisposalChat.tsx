import { useState, type FormEvent } from 'react';
import {
  sendRepairDisposalChat,
  type AccessTier,
  type ChatTurn,
} from '../api/passportClient';

interface RepairDisposalChatProps {
  gtin: string;
  batch: string;
  serial: string;
  modelName: string;
  accessTier: AccessTier;
  token: string | null;
}

export function RepairDisposalChat({
  gtin,
  batch,
  serial,
  modelName,
  accessTier,
  token,
}: RepairDisposalChatProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      content: `Ask me about safe handling, fire extinguishing agents, hazardous substances, or EU Article 74 disposal for ${modelName}.`,
    },
  ]);

  const starterPrompts =
    accessTier === 'PUBLIC'
      ? [
          'How do I safely dispose of this battery?',
          'What fire extinguishing agent is required?',
          'Which hazardous materials are inside?',
        ]
      : [
          'What tools and sequence are required to dismantle this pack?',
          'What is the current State of Health remaining capacity?',
          'What PPE safety measures apply during repair?',
        ];

  async function askQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;

    const nextHistory: ChatTurn[] = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const result = await sendRepairDisposalChat({
        gtin,
        batch,
        serial,
        message: trimmed,
        history: nextHistory.slice(-6),
        token,
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: result.reply,
          citedPoints: result.citedPoints,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Unable to reach Repair & Disposal assistant.',
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void askQuestion(input);
  }

  if (!open) {
    return (
      <button
        id="btn-open-repair-chat"
        type="button"
        className="chat-launcher"
        onClick={() => setOpen(true)}
      >
        <span>Repair &amp; Disposal AI</span>
      </button>
    );
  }

  return (
    <aside className="chat-drawer" aria-label="Repair and Disposal AI Assistant">
      <div className="chat-drawer-header">
        <div>
          <h2 className="chat-drawer-title">Repair &amp; Disposal AI</h2>
          <p className="chat-drawer-sub">
            Grounded strictly in {accessTier.replace('_', ' ')} passport fields
          </p>
        </div>
        <button
          id="btn-close-repair-chat"
          type="button"
          className="btn btn-ghost-dark"
          style={{ padding: '4px 10px', fontSize: '0.8rem' }}
          onClick={() => setOpen(false)}
        >
          Close
        </button>
      </div>

      <div className="chat-messages">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`chat-bubble ${msg.role === 'user' ? 'chat-bubble--user' : 'chat-bubble--assistant'}`}
          >
            <div>{msg.content}</div>
            {msg.citedPoints && msg.citedPoints.length > 0 && (
              <div className="chat-citations">
                {msg.citedPoints.slice(0, 6).map((pt) => (
                  <span key={pt} className="chat-cite-tag">
                    Point {pt}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="chat-bubble chat-bubble--assistant">Checking authorized passport data…</div>
        )}
      </div>

      <div className="chat-starters">
        {starterPrompts.map((prompt, idx) => (
          <button
            key={idx}
            type="button"
            className="starter-chip"
            disabled={sending}
            onClick={() => void askQuestion(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>

      <form className="chat-form" onSubmit={handleSubmit}>
        <label htmlFor="repair-chat-input" className="sr-only">
          Ask about repair or disposal
        </label>
        <input
          id="repair-chat-input"
          type="text"
          className="form-input"
          placeholder="Ask about disposal, fire safety, or repair…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
        />
        <button id="btn-send-chat" type="submit" className="btn btn-primary" disabled={sending}>
          Send
        </button>
      </form>
    </aside>
  );
}
