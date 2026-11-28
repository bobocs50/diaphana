import { useState, type ReactNode } from "react";
import { Activity, ClipboardList, Send, User } from "lucide-react";
import {
  Button, Chip, CtaButton, CtaLink, DarkPanel, DataCard, Eyebrow, FadeUp, Glass, GlassMenu, LineReveal, Mono, Nav,
  PanelList, Pill, SegmentBar, Segmented, Showcase,
} from "./index";
import styles from "./KitPreview.module.css";

// Every label here is kit sample copy, not anatomy or medical content (AGENTS.md).
const CHIPS = ["Why did this happen?", "Simpler please", "What happens next?"];
const STYLES = [
  { id: "sketch", label: "Sketch" },
  { id: "cartoon", label: "Cartoon" },
  { id: "words", label: "Words" },
] as const;
type StyleId = (typeof STYLES)[number]["id"];

const COLOURS = [
  { name: "--field", note: "page" },
  { name: "--field-top", note: "page, top" },
  { name: "--ink", note: "text" },
  { name: "--muted", note: "secondary" },
  { name: "--faint", note: "labels" },
  { name: "--hairline", note: "rules" },
  { name: "--accent", note: "pale pill" },
  { name: "--on-solid", note: "text on white" },
];
const MARKS = [
  { name: "--mark-damaged", note: "damaged" },
  { name: "--mark-important", note: "important" },
  { name: "--mark-unclear", note: "unclear · status only" },
  { name: "--mark-understood", note: "understood · status only" },
];
const SPACES = [1, 2, 3, 4, 5, 6];
const SPACE_PX = [4, 8, 12, 18, 28, 34];

function Section({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className={styles.section}>
      <header className={styles.sectionHead}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className={styles.h2}>{title}</h2>
      </header>
      {children}
    </section>
  );
}

export function KitPreview() {
  const [chip, setChip] = useState(CHIPS[0]);
  const [nav, setNav] = useState("type");
  const [style, setStyle] = useState<StyleId>("sketch");
  const [row, setRow] = useState("overview");
  const [replay, setReplay] = useState(0);
  const [menuRow, setMenuRow] = useState("name");

  return (
    <div className={styles.shell}>
    <div className={styles.page}>
      <div className={styles.navBar}>
        <Nav
          mark={<Activity size={20} strokeWidth={1.6} />}
          markLabel="diaphana home"
          current={nav}
          onSelect={(id) => { setNav(id); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }}
          items={[
            { id: "type", label: "Type" },
            { id: "glass", label: "Glass" },
            { id: "stage", label: "Stage" },
            { id: "dark", label: "Dark" },
            { id: "motion", label: "Motion" },
          ]}
        />
      </div>

      <FadeUp className={styles.hero}>
        <Eyebrow>diaphana · UI kit</Eyebrow>
        <h1 className={styles.h1}>Liquid glass<br />on a violet field.</h1>
        <p className={styles.lede}>Tokens and components from docs/FRONTEND.md section 4, built with the recipes of docs/DESIGN.md 5 to 7. Everything on this page is sample copy.</p>
      </FadeUp>

      <Section id="type" eyebrow="3 · Type" title="Figtree and IBM Plex Mono">
        <div className={styles.typeGrid}>
          <p className={styles.display300}>Figtree 300 headline</p>
          <p className={styles.display400}>Figtree 400 headline</p>
          <p className={styles.body500}>Figtree 500 for emphasis. Never above 500.</p>
          <p className={styles.body400}>Figtree 400 body. Sentence case, calm, second person, short.</p>
          <Mono>IBM Plex Mono 400 · part_id · 1.42 s</Mono>
          <Eyebrow>Eyebrow · mono 500 uppercase .14em</Eyebrow>
        </div>
      </Section>

      <Section id="colour" eyebrow="4 · Colour" title="Violet field, white ink">
        <div className={styles.swatches}>
          {COLOURS.map((c) => (
            <div key={c.name} className={styles.swatch}>
              <span className={styles.chipColour} style={{ background: `var(${c.name})` }} />
              <Mono>{c.name}</Mono>
              <span className={styles.note}>{c.note}</span>
            </div>
          ))}
        </div>
        <Eyebrow>Marks and status: never chrome</Eyebrow>
        <div className={styles.swatches}>
          {MARKS.map((c) => (
            <div key={c.name} className={styles.swatch}>
              <span className={styles.chipColour} style={{ background: `var(${c.name})` }} />
              <Mono>{c.name}</Mono>
              <span className={styles.note}>{c.note}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section id="glass" eyebrow="5 · Liquid glass" title="Glass for floating things">
        <div className={styles.glassRow}>
          <Glass className={styles.glassTile}><Mono>.glass</Mono></Glass>
          <Glass live className={styles.glassTile}><span className={styles.liveLabel}>.glass.is-live</span></Glass>
        </div>

        <Eyebrow>5.1 · Buttons</Eyebrow>
        <div className={styles.row}>
          <Button variant="primary"><Send size={16} strokeWidth={1.8} />Send to patient</Button>
          <Button variant="quiet">Change style</Button>
          <Button variant="quiet" disabled>Disabled</Button>
        </div>

        <Eyebrow>Question chips · the selected one is live</Eyebrow>
        <div className={styles.chipColumn}>
          {CHIPS.map((c) => (
            <Chip key={c} live={c === chip} onClick={() => setChip(c)}>{c}</Chip>
          ))}
        </div>

        <Eyebrow>5.2 · Nav pill and CTA</Eyebrow>
        <div className={styles.row}>
          <CtaButton>Start the visit</CtaButton>
          <CtaLink href="#motion">Jump to motion</CtaLink>
        </div>
      </Section>

      <Section id="stage" eyebrow="Stage" title="Pills, data cards and the glass menu">
        <Eyebrow>Pills · 44 px, mono uppercase</Eyebrow>
        <div className={styles.row}>
          <Pill tone="dark" mark="square">Prev</Pill>
          <Pill tone="pale" mark="arrow">Next</Pill>
          <Pill tone="white" mark="square">Close</Pill>
          <Pill tone="white" mark="dot">Start</Pill>
          <Pill tone="glass">Quiet glass</Pill>
          <Pill tone="white" disabled>Disabled</Pill>
        </div>

        <Eyebrow>Data cards · darker violet glass, segment bar</Eyebrow>
        <div className={styles.glassRow}>
          <DataCard>
            <p className={styles.note}>Sample count</p>
            <p className={styles.display300}>3 / 5</p>
            <SegmentBar total={5} filled={3} label="sample segments" />
          </DataCard>
          <DataCard selected>
            <p className={styles.body500}>Selected card</p>
            <p className={styles.note}>Sample text</p>
            <SegmentBar total={2} filled={1} tone="unclear" label="sample segments" />
          </DataCard>
          <DataCard dashed>
            <p className={styles.body500}>Empty card</p>
            <p className={styles.note}>Nothing in it yet</p>
            <SegmentBar total={1} filled={0} label="sample segments" />
          </DataCard>
        </div>

        <Eyebrow>Glass menu · arrow keys move, Enter takes</Eyebrow>
        <GlassMenu
          title="Sample menu"
          counter="1 / 2"
          focused={menuRow}
          onFocus={setMenuRow}
          onActivate={setMenuRow}
          rows={[
            { id: "name", icon: <User size={20} strokeWidth={1.7} />, label: "Name", value: "Sample" },
            { id: "case", icon: <ClipboardList size={20} strokeWidth={1.7} />, label: "Case", value: "Sample" },
            { id: "more", icon: <Activity size={20} strokeWidth={1.7} />, label: "A row that leads on" },
          ]}
        />
      </Section>

      <Section id="dark" eyebrow="5.3 · Dark glass" title="Dark panels over the 3D scene">
        <div className={styles.scene}>
          <div className={styles.sceneSide}>
            <Segmented label="Board style" options={[...STYLES]} value={style} onChange={setStyle} />
            <PanelList
              active={row}
              onSelect={setRow}
              items={[
                { id: "overview", label: "Overview", dot: "var(--accent-alt)" },
                { id: "marks", label: "Marks", dot: "var(--mark-damaged)" },
                { id: "notes", label: "Notes", dot: "var(--mark-unclear)" },
                { id: "sources", label: "Sources", dot: "var(--mark-important)" },
              ]}
            />
          </div>
          <Showcase className={styles.showcase}>
            <Eyebrow className={styles.darkEyebrow}>Sample card</Eyebrow>
            <p className={styles.showcaseTitle}>Dark glass info card</p>
            <p className={styles.showcaseBody}>Sits on top of the body in live doctor mode. Sample text only.</p>
          </Showcase>
          <DarkPanel className={styles.pillBar}>
            <Mono className={styles.darkMono}>Stand-in backdrop, not the 3D body · blur 18 · saturate 150%</Mono>
          </DarkPanel>
        </div>
      </Section>

      <Section id="shape" eyebrow="6 · Shape and space" title="Radii and spacing">
        <div className={styles.row}>
          <div className={styles.radius} style={{ borderRadius: "var(--glass-radius)" }}><Mono>22px</Mono></div>
          <div className={styles.radius} style={{ borderRadius: "var(--radius)" }}><Mono>14px</Mono></div>
          <div className={styles.radius} style={{ borderRadius: "var(--radius-small)" }}><Mono>10px</Mono></div>
          <div className={styles.radius} style={{ borderRadius: "var(--radius-pill)" }}><Mono>999px</Mono></div>
        </div>
        <div className={styles.spaces}>
          {SPACES.map((n, i) => (
            <div key={n} className={styles.space}>
              <span className={styles.spaceBar} style={{ width: `var(--space-${n})` }} />
              <Mono>--space-{n} · {SPACE_PX[i]}px</Mono>
            </div>
          ))}
        </div>
      </Section>

      <Section id="motion" eyebrow="7 · Motion" title="Fade up, press, words after the frame">
        <div className={styles.row}>
          <Button variant="quiet" onClick={() => setReplay((r) => r + 1)}>Replay</Button>
          <Mono>140 / 220 / 320 ms · enter cubic-bezier(.22,1,.36,1)</Mono>
        </div>
        <div key={replay} className={styles.motionDemo}>
          <FadeUp><Glass className={styles.frame}><Mono>frame</Mono></Glass></FadeUp>
          <LineReveal
            className={styles.lines}
            lines={["Sample line one follows the frame by 120 ms.", "Each next line waits 20 ms more.", "Reduced motion turns this into a plain fade."]}
          />
        </div>
      </Section>
    </div>
    </div>
  );
}
