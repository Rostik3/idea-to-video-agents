import Link from 'next/link';
import type { ReactNode } from 'react';
import { API } from '@/lib/api';
import { Arrow, Check, Logo } from '@/components/ui';
import { AccessForm, CopyButton, LoopVideo } from '@/components/landing/client';

const display = 'font-display font-extrabold tracking-[-0.04em]';
const h2 = `${display} text-[clamp(36px,4.6vw,64px)] leading-none`;
const section = 'mx-auto max-w-[1280px] px-10 pt-[clamp(80px,9vw,136px)] max-[820px]:px-5';

const Eyebrow = ({ children }: { children: ReactNode }) => <span className="text-[13px] font-bold tracking-[0.12em] text-accent uppercase">{children}</span>;
const Lead = ({ children }: { children: ReactNode }) => <p className="text-lg leading-relaxed text-soft">{children}</p>;

const STEPS = [
  ['Idea', 'A few sentences, up to 1,500 characters. A guardrail checks it first.'],
  ['World bible', 'Characters with a fixed look and voice, the setting, its rules and a visual style.'],
  ["Writers' room", 'A lead writer, researcher, writer, continuity editor and dialogue editor draft against canon.'],
  ['You approve the script', 'Edit lines, send it back with a comment, or approve. You see the price first.', true],
  ['First frames', 'One first frame per shot, with Soul ID keeping characters consistent.'],
  ['You approve the frames', 'Approve each frame, or regenerate it with a comment.', true],
  ['Video', 'Your frames are animated with the model you picked.'],
  ['Automatic quality check', 'Every shot is scored. Weak shots are regenerated automatically.'],
  ['Library', 'The clip lands in your library, grouped by story, ready to download or continue.'],
] as const;

const EPISODES = [
  { n: '01', title: 'Arrival', line: 'Mira comes back to the lighthouse.', img: '/images/ep-1.webp' },
  { n: '02', title: 'Low tide', line: 'Circles in the sand point the way.', img: '/images/ep-2.webp' },
  { n: '03', title: 'The keeper', line: 'Theo knows why the clock stopped.', img: '/images/ep-3.webp' },
  { n: '04', title: 'Tide clock', line: 'The lantern shows the harbor flooded.', video: '/videos/ep-4-video.mp4' },
  { n: '05', title: 'Storm warning', line: 'The beam wakes on its own.', img: '/images/ep-5.webp' },
];

const PORTRAITS = [1, 2, 3, 4].map((i) => `/images/mira-portrait-${i}.webp`);

const FAQ = [
  [
    'Why is it invite-only?',
    "Every episode runs paid video models, and the pipeline is still in active development. We're letting creators in gradually so each one gets a studio that works. Request access below and tell us what you want to make.",
  ],
  ['Which models can I use?', 'Seedance 2.5, Kling 3.0 Pro and Hailuo 2.3. You choose per episode, along with resolution, aspect ratio, clip length and audio.'],
  [
    'How do costs work?',
    'Every step that calls a paid model shows its cost before it runs. You approve the script with a live price, and video is generated only after you approve the first frames. Soul ID costs about $0.013 for four portraits and about $2.50 once to train.',
  ],
  [
    'Who owns the clips I make?',
    "You do. Your ideas, scripts, worlds and clips belong to you, and you can use them however you like, including commercially, within the terms of the video and AI providers that generate them. We don't use your stories to train models.",
  ],
  [
    'Can I continue a story later?',
    'Yes. Every story keeps its canon, characters and memory of past episodes, so the next episode picks up where the last one ended. Open the story on Home and write episode N+1.',
  ],
  [
    'Can other people see my stories?',
    'No. Your worlds, runs, characters and clips are visible only to your account.',
  ],
];

const MCP_CONFIG = `{
  "mcpServers": {
    "imastudio": {
      "type": "http",
      "url": "${API}/mcp",
      "headers": { "Authorization": "Bearer ima_…" }
    }
  }
}`;

export default function Landing() {
  return (
    <div className="relative overflow-x-clip bg-bg text-fg">
      <header className="relative z-[2] mx-auto flex max-w-[1280px] items-center justify-between gap-5 px-10 py-6 max-[820px]:px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={34} />
          <span className={`${display} text-[26px]`}>imastudio</span>
        </Link>
        <nav aria-label="Main" className="flex gap-1 rounded-[14px] border border-line bg-panel p-[5px] text-sm font-medium max-[820px]:hidden">
          {[
            ['#how', 'How it works'],
            ['#world', 'Worlds'],
            ['#models', 'Models'],
            ['#mcp', 'MCP'],
            ['#faq', 'FAQ'],
          ].map(([href, label]) => (
            <a key={href} href={href} className="px-3.5 py-2 text-soft hover:text-accent">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-4">
          <Link href="/signin" className="text-sm font-medium text-soft hover:text-accent">
            Sign in
          </Link>
          <a href="#access" className="rounded-xl bg-accent px-4 py-[11px] text-sm font-bold whitespace-nowrap text-on-accent">
            Request access
          </a>
        </div>
      </header>

      <section aria-labelledby="hero-h" className="relative mx-auto flex max-w-[1280px] flex-col items-center gap-6.5 px-10 pt-12 text-center max-[820px]:px-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-[400px] -top-20 bottom-0 bg-[radial-gradient(rgba(255,255,255,.06)_1px,transparent_1px)] bg-[length:24px_24px]"
        />
        <div className="relative flex items-center gap-2.5 rounded-full border border-line bg-panel py-1.5 pr-3.5 pl-1.5 text-[13px] text-soft">
          <span className="rounded-full bg-accent px-2.5 py-[3px] font-bold text-on-accent">Invite-only</span>
          AI video for serialized stories
        </div>
        <h1 id="hero-h" className={`${display} relative max-w-[1100px] text-[clamp(46px,7.8vw,112px)] leading-[1.02] tracking-[-0.05em]`}>
          Every episode <span className="rounded-[.12em] bg-accent px-[.12em] text-on-accent">remembers</span> the last.
        </h1>
        <p className="relative max-w-[640px] text-[clamp(17px,1.4vw,19px)] leading-normal text-soft">
          Turn a few sentences into a finished clip. Your world keeps its canon, characters keep their face and voice, and you approve the script and first frames
          before anything paid runs.
        </p>
        <figure
          aria-label="Example idea being typed"
          className="pop relative mt-1.5 flex w-full max-w-[780px] items-center gap-3 rounded-[20px] border border-line bg-panel py-2.5 pr-2.5 pl-5 shadow-[0_0_0_6px_rgba(198,244,50,.06)]"
        >
          <div className="flex min-w-0 flex-1 items-center text-left text-[17px]">
            <span className="typed inline-block max-w-full overflow-hidden whitespace-nowrap">The keeper&apos;s daughter finds a lantern that shows tomorrow.</span>
            <span aria-hidden="true" className="caret ml-0.5 inline-block h-[22px] w-0.5 shrink-0 bg-accent" />
          </div>
          <span className="shrink-0 text-[13px] text-muted tabular-nums max-[820px]:hidden">57/1500</span>
          <span className="flex shrink-0 items-center gap-2 rounded-[14px] bg-accent px-4 py-[13px] text-[15px] font-bold text-on-accent">
            Make it
            <Arrow size={14} />
          </span>
        </figure>
        <div className="relative flex flex-wrap justify-center gap-3">
          <a href="#access" className="rounded-[14px] bg-fg px-7 py-4 text-base font-bold text-on-accent hover:bg-soft">
            Request access
          </a>
          <a href="#how" className="flex items-center gap-2.5 rounded-[14px] bg-raised px-6 py-4 text-base font-semibold hover:text-accent">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="#C6F432">
              <path d="M7 4.5v15l13-7.5z" />
            </svg>
            See how it works
          </a>
        </div>

        <div className="relative mt-7.5 flex h-[420px] w-full items-center justify-center gap-5.5">
          <Card src="/images/ep-1.webp" className="w-[150px] translate-y-[30px] -rotate-[7deg] rounded-[18px]" />
          <Card src="/images/ep-2.webp" className="w-[184px] translate-y-2.5 -rotate-3 rounded-[20px]" />
          <div className="pop relative aspect-9/16 w-[222px] shrink-0 overflow-hidden rounded-3xl border-2 border-accent bg-[#22301c] shadow-[0_30px_80px_-20px_rgba(198,244,50,.3)]">
            <LoopVideo src="/videos/ep-4-video.mp4" label="Episode 4 of The Lantern Keepers" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute right-2.5 bottom-4 left-2.5 text-[13px] font-bold text-white [text-shadow:0_1px_3px_rgba(0,0,0,.9)]">It shows tomorrow.</div>
          </div>
          <Card src="/images/ep-3.webp" className="w-[184px] translate-y-2.5 rotate-3 rounded-[20px]" />
          <Card src="/images/ep-5.webp" className="w-[150px] translate-y-[30px] rotate-[7deg] rounded-[18px]" />

          <div className="float absolute top-10 left-[calc(50%-470px)] flex flex-col gap-2 rounded-2xl border border-line bg-panel p-3 text-left shadow-[0_20px_40px_-16px_rgba(0,0,0,.9)] max-[820px]:hidden">
            <span className="text-xs font-semibold text-soft">Soul ID · Mira</span>
            <div className="flex gap-1.5">
              {PORTRAITS.map((p, i) => (
                <img key={p} src={p} alt="" className={`h-[34px] w-[34px] rounded-lg object-cover ${i === 1 ? 'outline-2 outline-offset-1 outline-accent' : ''}`} />
              ))}
            </div>
          </div>
          <div className="float absolute top-[70px] right-[calc(50%-480px)] flex flex-col gap-1.5 rounded-2xl border border-line bg-panel px-3.5 py-3 text-left text-[13px] shadow-[0_20px_40px_-16px_rgba(0,0,0,.9)] max-[820px]:hidden">
            <span className="font-semibold text-soft">Auto QC · shot 3</span>
            <div className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 tabular-nums">
              <span className="text-muted">Prompt match</span>
              <span>9.4</span>
              <span className="text-muted">Character</span>
              <span>9.1</span>
              <span className="text-muted">Technical</span>
              <span>9.7</span>
            </div>
            <span className="mt-0.5 self-start rounded-md bg-ok-wash px-2 py-[3px] text-xs font-semibold text-ok">Passed</span>
          </div>
          <div className="absolute bottom-[18px] left-[calc(50%-430px)] flex items-center gap-2 rounded-xl bg-fg px-3.5 py-[9px] text-[13px] font-semibold text-on-accent max-[820px]:hidden">
            <Check />
            “Theo” → Theo Vance · canon
          </div>
          <div className="absolute right-[calc(50%-320px)] bottom-[34px] rounded-xl border border-line bg-raised px-3.5 py-[9px] text-[13px] font-semibold max-[820px]:hidden">
            Kling 3.0 Pro · 9:16
          </div>
        </div>
      </section>

      <section id="how" aria-labelledby="how-h" className={`${section} flex flex-col gap-10`}>
        <div className="flex max-w-[760px] flex-col gap-3.5">
          <Eyebrow>How it works</Eyebrow>
          <h2 id="how-h" className={h2}>
            From a few sentences to a finished clip.
          </h2>
          <Lead>Nine steps. Two of them are yours, and nothing paid runs before them.</Lead>
        </div>
        <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(228px,100%),1fr))] gap-3">
          {STEPS.map(([title, text, yours], i) => (
            <li key={title} className={`flex flex-col gap-2.5 rounded-[18px] p-5 ${yours ? 'border-2 border-accent bg-lime-wash' : 'border border-line bg-panel'}`}>
              <span className="flex items-center justify-between">
                <span className={`font-display text-[28px] font-extrabold ${yours ? 'text-accent' : 'text-muted'}`}>{String(i + 1).padStart(2, '0')}</span>
                {yours && <span className="rounded-md bg-accent px-2 py-[3px] text-xs font-bold text-on-accent">You</span>}
              </span>
              <strong className="text-[17px]">{title}</strong>
              <span className={`text-[15px] leading-normal ${yours ? 'text-[#d4dad0]' : 'text-soft'}`}>{text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section id="world" aria-labelledby="world-h" className={`${section} grid grid-cols-[repeat(auto-fit,minmax(min(460px,100%),1fr))] items-center gap-14`}>
        <div className="flex flex-col gap-4.5">
          <Eyebrow>Canon</Eyebrow>
          <h2 id="world-h" className={h2}>
            Your world remembers.
          </h2>
          <Lead>
            Every world keeps a knowledge graph of its canon: characters, places, rules and what happened in each episode. The continuity editor checks every new
            script against it before you see it.
          </Lead>
          <ul className="flex flex-col gap-3 text-base">
            {['World rules hold in every scene.', 'Names resolve to the right character: “Theo” is Theo Vance.', 'Upload your own documents to grow the canon.'].map((t) => (
              <li key={t} className="flex items-start gap-3">
                <span className="mt-0.5 text-accent">
                  <Check size={20} stroke={2.6} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative min-h-[460px] overflow-hidden rounded-3xl border border-line bg-panel">
          <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,.05)_1px,transparent_1px)] bg-[length:20px_20px]" />
          <div className="absolute top-4 right-4.5 left-4.5 flex justify-between text-xs text-muted">
            <span>Knowledge · The Lantern Keepers</span>
            <span className="tabular-nums">entities · relations · canon</span>
          </div>
          <svg aria-hidden="true" viewBox="0 0 560 460" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            <g stroke="#2A2E33" strokeWidth="1.5">
              <line x1="150" y1="150" x2="290" y2="110" />
              <line x1="150" y1="150" x2="210" y2="250" />
              <line x1="290" y1="110" x2="420" y2="170" />
              <line x1="210" y1="250" x2="420" y2="170" />
              <line x1="210" y1="250" x2="330" y2="300" />
              <line x1="420" y1="170" x2="330" y2="300" />
              <line x1="150" y1="150" x2="80" y2="270" />
            </g>
            <line x1="290" y1="110" x2="420" y2="170" stroke="#C6F432" strokeWidth="2" />
          </svg>
          <Node x="22%" y="29%" className="rounded-full bg-accent font-bold text-on-accent">
            Mira
          </Node>
          <Node x="52%" y="22%" className="rounded-full bg-fg font-bold text-on-accent shadow-[0_0_0_4px_rgba(198,244,50,.35)]">
            Theo Vance
          </Node>
          <Node x="75%" y="37%" className="rounded-[10px] border border-line-strong bg-raised">
            Lighthouse
          </Node>
          <Node x="37%" y="54%" className="rounded-[10px] border border-line-strong bg-raised">
            Lantern
          </Node>
          <Node x="59%" y="65%" className="rounded bg-caution-wash font-semibold text-caution">
            Rule 3
          </Node>
          <Node x="14%" y="59%" className="rounded-full border border-dashed border-line-strong text-xs text-soft">
            EP 01
          </Node>
          <div className="float absolute bottom-4.5 left-4.5 flex w-[min(300px,calc(100%-36px))] flex-col gap-2 rounded-2xl border border-line bg-bg px-4 py-3.5 shadow-[0_20px_40px_-16px_rgba(0,0,0,.9)]">
            <span className="self-start rounded-md bg-ok-wash px-1.5 py-0.5 text-[11px] font-bold text-ok">CONTINUITY</span>
            <span className="text-sm leading-snug">
              “Theo” resolved to <strong>Theo Vance</strong>, canon since Episode 1.
            </span>
          </div>
          <div className="absolute right-4.5 bottom-4.5 flex w-[210px] flex-col gap-1.5 rounded-2xl border border-line-strong bg-raised px-4 py-3.5 text-[13px] max-[820px]:hidden">
            <strong className="text-sm">Theo Vance</strong>
            <span className="text-muted">Also: Theo, the harbor master</span>
            <span className="text-soft">Grey beard · navy oilskin coat · low, unhurried voice</span>
            <span className="text-muted">Seen in EP 01, 03, 04</span>
          </div>
        </div>
      </section>

      <section aria-labelledby="char-h" className={`${section} grid grid-cols-[repeat(auto-fit,minmax(min(460px,100%),1fr))] items-center gap-14`}>
        <div className="order-2 flex flex-col gap-4.5">
          <Eyebrow>Soul ID</Eyebrow>
          <h2 id="char-h" className={h2}>
            Characters that stay themselves.
          </h2>
          <Lead>
            Generate four reference portraits, pick the right ones, and train once. From then on, the character looks the same in every shot of every episode, and
            speaks with the voice written into the world bible.
          </Lead>
        </div>
        <div className="order-1 flex flex-col gap-5 rounded-3xl border border-line bg-panel p-6">
          <div className="flex items-center justify-between">
            <strong className="text-[15px]">Mira · Soul ID</strong>
            <span className="rounded-md bg-ok-wash px-2 py-[3px] text-xs font-bold text-ok">Trained</span>
          </div>
          <div className="grid grid-cols-4 gap-2.5">
            {PORTRAITS.map((p, i) => (
              <img
                key={p}
                src={p}
                alt={`Mira, reference portrait ${i + 1}${i === 1 ? ', picked' : ''}`}
                className={`aspect-square w-full rounded-[14px] object-cover ${i === 1 ? 'outline-3 outline-offset-2 outline-accent' : 'border border-line'}`}
              />
            ))}
          </div>
          <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(130px,100%),1fr))] gap-2 text-[13px]">
            {[
              ['Generate 4', '~$0.013'],
              ['Pick', 'Free'],
              ['Train once', '~$2.50'],
            ].map(([a, b]) => (
              <li key={a} className="flex flex-col gap-0.5 rounded-xl bg-raised px-3 py-2.5">
                <strong>{a}</strong>
                <span className="text-muted tabular-nums">{b}</span>
              </li>
            ))}
            <li className="flex flex-col gap-0.5 rounded-xl bg-accent px-3 py-2.5 text-on-accent">
              <strong>Every shot</strong>
              <span>Same face</span>
            </li>
          </ol>
          <div className="flex items-start gap-3 rounded-[14px] border border-line px-4 py-3.5 text-sm leading-normal">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#C6F432" strokeWidth="2" strokeLinecap="round" className="mt-0.5 shrink-0">
              <path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4" />
            </svg>
            <span>
              <strong>Voice</strong> <span className="text-soft">Soft and clear, slightly husky. Quick when she&apos;s excited, very quiet when she&apos;s afraid.</span>
            </span>
          </div>
        </div>
      </section>

      <section aria-labelledby="pay-h" className={section}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] items-center gap-12 rounded-[28px] border border-line bg-panel p-[clamp(24px,4vw,56px)]">
          <div className="flex flex-col gap-4.5">
            <Eyebrow>Approve before you pay</Eyebrow>
            <h2 id="pay-h" className={h2}>
              Nothing paid runs until you say so.
            </h2>
            <Lead>Two gates: the script, then the first frames. The price updates live as you change model, resolution, aspect ratio, clip length and audio.</Lead>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] items-start gap-3.5">
            <div className="flex flex-col gap-2.5 rounded-[18px] border border-accent bg-bg p-4 text-sm">
              <div className="flex items-center gap-2.5">
                <span className="font-display text-[26px] font-extrabold text-accent">02</span>
                <span className="flex flex-col">
                  <strong>Lamp room · night</strong>
                  <span className="text-xs text-muted">Mira, Theo Vance</span>
                </span>
              </div>
              <div className="flex flex-col gap-1.5 rounded-xl border border-accent bg-raised px-3 py-2.5">
                <span className="text-[11px] font-bold text-accent">THEO VANCE · editing</span>
                <span className="leading-snug">Put it down, Mira. Some lights aren&apos;t meant to be lit.</span>
                <span className="text-xs text-muted tabular-nums">53/220 · fits one subtitle</span>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 rounded-[18px] border border-line bg-bg p-4 tabular-nums">
              <span className="text-xs text-muted">You pay next · 4 first frames</span>
              <span className="font-display text-5xl leading-none font-extrabold tracking-[-0.03em]">$0.016</span>
              <div className="flex justify-between border-t border-line pt-2 text-[13px] text-soft">
                <span>Video after frame review</span>
                <span>$1.18</span>
              </div>
              <div className="flex justify-between text-[13px] text-soft">
                <span>Clip estimate</span>
                <span className="font-semibold text-fg">$1.20</span>
              </div>
              <span className="mt-1 rounded-xl bg-accent p-3 text-center font-bold text-on-accent">Approve script</span>
            </div>
          </div>
        </div>
      </section>

      <section id="models" aria-labelledby="models-h" className={`${section} flex flex-col gap-10`}>
        <div className="flex max-w-[760px] flex-col gap-3.5">
          <Eyebrow>Models and quality</Eyebrow>
          <h2 id="models-h" className={h2}>
            Pick the model. We check every shot.
          </h2>
          <Lead>
            Choose the model, aspect ratio and clip length for each episode. Every shot is scored on prompt match, character consistency and technical quality, plus an
            audio check. Weak shots are regenerated before you ever see them.
          </Lead>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-3.5">
          <div className="flex flex-col gap-4 rounded-[20px] border border-line bg-panel p-5.5">
            <span className="text-[13px] text-muted">Video models</span>
            <div className="flex flex-col gap-2 font-semibold">
              <span className="flex items-center justify-between rounded-[14px] border-2 border-accent bg-raised px-4 py-3.5">
                Seedance 2.5
                <span className="h-2.5 w-2.5 rounded-full bg-accent" />
              </span>
              <span className="rounded-[14px] border-2 border-line bg-raised px-4 py-3.5">Kling 3.0 Pro</span>
              <span className="rounded-[14px] border-2 border-line bg-raised px-4 py-3.5">Hailuo 2.3</span>
            </div>
          </div>
          <div className="flex flex-col gap-4 rounded-[20px] border border-line bg-panel p-5.5">
            <span className="text-[13px] text-muted">Aspect ratio</span>
            <div className="flex flex-1 items-end justify-center gap-5.5 py-2.5 text-sm font-semibold">
              <span className="flex flex-col items-center gap-2.5">
                <span className="h-[120px] w-[68px] rounded-[10px] border-3 border-accent" />
                9:16
              </span>
              <span className="flex flex-col items-center gap-2.5 text-soft">
                <span className="h-[68px] w-[120px] rounded-[10px] border-3 border-line-strong" />
                16:9
              </span>
              <span className="flex flex-col items-center gap-2.5 text-soft">
                <span className="h-[84px] w-[84px] rounded-[10px] border-3 border-line-strong" />
                1:1
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-3.5 rounded-[20px] border border-line bg-panel p-5.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[13px] text-muted">Auto QC · shot 3</span>
              <span className="rounded-md bg-accent px-2 py-[3px] text-xs font-bold text-on-accent">Regenerating</span>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 tabular-nums">
              {[
                ['Prompt match', 9.4, false],
                ['Character consistency', 6.2, true],
                ['Technical quality', 9.7, false],
              ].map(([k, v, low]) => (
                <Score key={String(k)} label={String(k)} value={Number(v)} low={Boolean(low)} />
              ))}
              <span>Audio check</span>
              <span className="text-ok">Pass</span>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="lib-h" className={`${section} grid grid-cols-[repeat(auto-fit,minmax(min(460px,100%),1fr))] items-center gap-14`}>
        <div className="flex flex-col gap-4.5">
          <Eyebrow>Library</Eyebrow>
          <h2 id="lib-h" className={h2}>
            Every clip, grouped by story.
          </h2>
          <Lead>Select episodes and stitch them into one video without re-encoding. Subtitles come as a separate track you can switch on and off.</Lead>
        </div>
        <div className="flex flex-col gap-4 rounded-3xl border border-line bg-panel p-5.5">
          <div className="flex items-center justify-between text-sm">
            <strong>The Lantern Keepers</strong>
            <span className="text-muted">4 clips</span>
          </div>
          <div className="grid grid-cols-4 gap-2.5">
            {EPISODES.slice(0, 4).map((e, i) => (
              <span key={e.n} className={`relative aspect-9/16 overflow-hidden rounded-xl bg-[#22301c] ${i < 3 ? 'outline-2 outline-offset-2 outline-accent' : ''}`}>
                {e.img && <img src={e.img} alt="" className="absolute inset-0 h-full w-full object-cover" />}
                <span
                  className={`absolute top-1.5 left-1.5 grid h-[18px] w-[18px] place-items-center rounded-[5px] ${i < 3 ? 'bg-accent text-on-accent' : 'border-2 border-muted'}`}
                >
                  {i < 3 && <Check size={11} stroke={4} />}
                </span>
                <span className="absolute bottom-1.5 left-1.5 text-[11px] font-semibold [text-shadow:0_1px_3px_rgba(0,0,0,.9)]">EP {e.n}</span>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-raised px-3.5 py-3 text-sm">
            <span>
              <strong>3 selected</strong> <span className="text-muted">· subtitles as a track</span>
            </span>
            <span className="rounded-[10px] bg-accent px-3.5 py-[9px] font-bold text-on-accent">Stitch</span>
          </div>
        </div>
      </section>

      <section id="mcp" aria-labelledby="mcp-h" className={`${section} grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] items-center gap-14`}>
        <div className="flex flex-col gap-4.5">
          <Eyebrow>For power users</Eyebrow>
          <h2 id="mcp-h" className={h2}>
            Run your studio from Claude.
          </h2>
          <Lead>Connect imastudio over MCP to start episodes and query canon from Claude Desktop or Claude Code.</Lead>
        </div>
        <div className="overflow-hidden rounded-[20px] border border-line bg-screen font-mono text-[13px] leading-[1.7]">
          <div className="flex items-center justify-between border-b border-raised px-4 py-2.5 text-xs text-muted">
            <span>.mcp.json · token from Settings</span>
            <CopyButton text={MCP_CONFIG} />
          </div>
          <pre className="overflow-x-auto px-4 py-4.5 whitespace-pre text-[#d4dad0]">{MCP_CONFIG}</pre>
          <div className="flex flex-col gap-2 border-t border-raised px-4 py-3.5">
            <span>
              <span className="text-accent">›</span> Start episode 6 of The Lantern Keepers: Mira tests the lantern at high tide.
            </span>
            <span>
              <span className="text-accent">›</span> What does canon say about Theo Vance&apos;s past?
            </span>
          </div>
        </div>
      </section>

      <section aria-labelledby="ex-h" className={`${section} flex flex-col gap-9`}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex max-w-[720px] flex-col gap-3.5">
            <Eyebrow>Example world</Eyebrow>
            <h2 id="ex-h" className={h2}>
              The Lantern Keepers
            </h2>
            <Lead>A lighthouse keeper&apos;s daughter, a harbor master with secrets, and a lantern that shows tomorrow. Five episodes, one canon.</Lead>
          </div>
          <Link href="/studio?world=lantern-keepers" className="rounded-xl bg-raised px-5 py-[13px] font-semibold hover:text-accent">
            Start from this world
          </Link>
        </div>
        <div role="list" aria-label="Episodes" className="scroller grid auto-cols-[minmax(200px,1fr)] grid-flow-col gap-3.5 overflow-x-auto pb-1.5">
          {EPISODES.map((e) => (
            <figure key={e.n} role="listitem" className="m-0 flex flex-col gap-2.5">
              <div className={`relative aspect-9/16 overflow-hidden rounded-[18px] bg-[#22301c] ${e.video ? 'border-2 border-accent' : 'border border-line'}`}>
                {e.video ? (
                  <LoopVideo src={e.video} className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <img src={e.img} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                )}
              </div>
              <figcaption className="flex flex-col gap-0.5">
                <strong>
                  EP {e.n} · {e.title}
                </strong>
                <span className="text-[13px] text-muted">{e.line}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section id="faq" aria-labelledby="faq-h" className={`${section} flex flex-wrap items-start gap-10`}>
        <h2 id="faq-h" className={`${h2} flex-[1_1_300px]`}>
          Questions
        </h2>
        <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-2.5">
          {FAQ.map(([q, a], i) => (
            <details key={q} open={i === 0} className="group rounded-[18px] border border-line bg-panel px-5.5 py-5">
              <summary className="flex justify-between gap-4 text-lg font-semibold">
                {q}
                <span aria-hidden="true" className="text-accent group-open:hidden">
                  +
                </span>
                <span aria-hidden="true" className="hidden text-accent group-open:inline">
                  −
                </span>
              </summary>
              <p className="mt-3.5 text-base leading-relaxed text-soft">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="access" aria-labelledby="access-h" className={section}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] items-center gap-12 rounded-[32px] bg-accent p-[clamp(24px,5vw,64px)] text-on-accent">
          <div className="flex flex-col gap-4.5">
            <h2 id="access-h" className={`${display} text-[clamp(40px,5.6vw,80px)] leading-[.98] tracking-[-0.045em]`}>
              Start your story world.
            </h2>
            <p className="text-lg leading-relaxed text-[#2a3310]">Tell us what you want to make. We&apos;ll email you when your invite is ready.</p>
          </div>
          <div className="rounded-[22px] bg-bg p-6 text-fg">
            <AccessForm />
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-5 px-10 pt-18 pb-12 text-sm text-muted max-[820px]:px-5">
        <span className="flex items-center gap-2.5">
          <Logo size={24} />
          <span className={`${display} text-lg text-fg`}>imastudio</span>
        </span>
        <nav aria-label="Footer" className="flex flex-wrap gap-6">
          <Link href="/privacy" className="text-soft hover:text-accent">
            Privacy
          </Link>
          <Link href="/terms" className="text-soft hover:text-accent">
            Terms
          </Link>
        </nav>
      </footer>
    </div>
  );
}

function Card({ src, className }: { src: string; className: string }) {
  return (
    <div className={`relative aspect-9/16 shrink-0 overflow-hidden border border-line bg-panel ${className}`}>
      <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
    </div>
  );
}

function Node({ x, y, className, children }: { x: string; y: string; className: string; children: ReactNode }) {
  return (
    <span className={`absolute -translate-x-1/2 -translate-y-1/2 px-3 py-[7px] text-[13px] whitespace-nowrap ${className}`} style={{ left: x, top: y }}>
      {children}
    </span>
  );
}

function Score({ label, value, low }: { label: string; value: number; low: boolean }) {
  return (
    <>
      <span>{label}</span>
      <span className={low ? 'text-caution' : ''}>{value.toFixed(1)}</span>
      <span className="col-span-2 -mt-1.5 block h-1.5 rounded bg-line">
        <span className={`block h-1.5 rounded ${low ? 'bg-caution' : 'bg-ok'}`} style={{ width: `${value * 10}%` }} />
      </span>
    </>
  );
}
