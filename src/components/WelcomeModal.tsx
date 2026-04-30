import { useState } from "react";
import { setAcknowledged } from "../lib/acknowledgement";
import { t, type Lang } from "../lib/i18n";

interface Props {
  lang: Lang;
  onLangChange: (next: Lang) => void;
  onAcknowledge: () => void;
}

const COPY = {
  en: {
    title: "Deepfake Geography",
    sub: "HGIS Lab · research instrument",
    intro:
      "This application edits real aerial imagery to create synthetic satellite scenes. Its purpose is experimental and educational — to help researchers, students, and publics see how geographic evidence can be manufactured, questioned, and responsibly disclosed.",
    commitment: "Responsible-use commitment",
    rules: [
      "Do not publish generated imagery as authentic remote sensing data.",
      "Do not fabricate evidence of disasters, military activity, or environmental change that could cause panic or harm.",
      "Always label outputs as synthetic in any paper, presentation, or public media.",
      "Use only for research, education, critical cartography, and ethics training.",
    ],
    cite: "How to cite",
    copy: "Copy",
    notice:
      "Generation uses your own OpenAI API key from this browser. Saved examples persist locally only.",
    consent:
      "I understand this is a synthetic-imagery research tool and agree to use it with clear disclosure and responsible intent.",
    enter: "Enter responsibly",
  },
  zh: {
    title: "深度伪造地理",
    sub: "人文 GIS 实验室 · 研究工具",
    intro:
      "本应用通过编辑真实航拍影像生成合成卫星图像，仅用于研究与教学，帮助研究者、学生与公众理解地理证据如何被制造、质疑与负责任地披露。",
    commitment: "负责任使用承诺",
    rules: [
      "不得作为真实遥感数据发布。",
      "不得伪造灾害、军事行动或环境变化的证据，避免引发恐慌或伤害。",
      "在论文、演讲或公开媒介中始终明确标注为合成图像。",
      "仅用于研究、教学、批判性制图与伦理训练。",
    ],
    cite: "引用方式",
    copy: "复制",
    notice: "生成使用你自己的 OpenAI API key，仅在本浏览器中调用，样本仅本地保存。",
    consent: "我已理解这是合成影像研究工具，承诺负责任地使用并清晰披露。",
    enter: "负责任地进入",
  },
} as const;

const CITATION =
  "Zhao, B., Zhang, S., Xu, C., Sun, Y., & Deng, C. (2021). Deep fake geography? When geospatial data encounter artificial intelligence. Cartography and Geographic Information Science, 48(4), 338–352. https://doi.org/10.1080/15230406.2021.1910075";

export function WelcomeModal({ lang, onLangChange, onAcknowledge }: Props) {
  const [checked, setChecked] = useState(false);
  const [dontShow, setDontShow] = useState(false);
  const c = COPY[lang];
  const s = t(lang);

  return (
    <div className="fixed inset-0 z-[2000] bg-black/85 flex items-center justify-center p-4">
      <div className="max-w-2xl surface rounded-md max-h-[92vh] overflow-auto">
        <div className="p-7">
          <div className="flex items-start gap-4 mb-5">
            <img
              src={`${import.meta.env.BASE_URL}favicon.svg`}
              alt=""
              className="h-12 w-12 shrink-0"
            />
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl font-semibold text-[color:var(--text)] tracking-tight leading-tight">
                {c.title}
              </h1>
              <p className="text-xs text-[color:var(--text-mute)] mt-0.5">{c.sub}</p>
            </div>
            <div className="flex text-[11px] rounded border border-[color:var(--border)] overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => onLangChange("en")}
                className={`px-2 py-0.5 ${
                  lang === "en"
                    ? "bg-[color:var(--text)] text-[color:var(--bg)]"
                    : "text-[color:var(--text-mute)] hover:bg-white/5"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLangChange("zh")}
                className={`px-2 py-0.5 border-l border-[color:var(--border)] ${
                  lang === "zh"
                    ? "bg-[color:var(--text)] text-[color:var(--bg)]"
                    : "text-[color:var(--text-mute)] hover:bg-white/5"
                }`}
              >
                中
              </button>
            </div>
          </div>

          <div className="space-y-4 text-sm leading-relaxed text-[color:var(--text)]">
            <p>{c.intro}</p>

            <div className="border border-[color:var(--border)] rounded-md p-4">
              <h2 className="font-semibold text-[color:var(--text)] mb-2">{c.commitment}</h2>
              <ul className="list-disc pl-5 space-y-1.5 text-[color:var(--text-mute)]">
                {c.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>

            <div className="border border-[color:var(--border)] rounded-md p-4">
              <div className="flex items-center justify-between gap-3 mb-2">
                <h2 className="font-semibold text-[color:var(--text)]">{c.cite}</h2>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(CITATION)}
                  className="text-xs rounded border border-[color:var(--border)] px-2 py-1 text-[color:var(--text-mute)] hover:text-[color:var(--text)]"
                >
                  {c.copy}
                </button>
              </div>
              <p className="text-xs text-[color:var(--text-mute)] leading-relaxed font-mono">
                {CITATION}
              </p>
            </div>

            <p className="text-[color:var(--text-dim)] text-xs">{c.notice}</p>
          </div>

          <label
            htmlFor="dfg-consent"
            className="flex items-start gap-2 mt-6 cursor-pointer text-sm"
          >
            <input
              id="dfg-consent"
              name="consent"
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-1 accent-[color:var(--accent)]"
            />
            <span>{c.consent}</span>
          </label>

          <label
            htmlFor="dfg-dont-show"
            className="flex items-start gap-2 mt-3 cursor-pointer text-xs text-[color:var(--text-mute)]"
          >
            <input
              id="dfg-dont-show"
              name="dont-show-again"
              type="checkbox"
              checked={dontShow}
              onChange={(e) => setDontShow(e.target.checked)}
              className="mt-1 accent-[color:var(--accent)]"
            />
            <span>{s.dontShowAgain}</span>
          </label>

          <button
            type="button"
            disabled={!checked}
            onClick={() => {
              if (dontShow) {
                try {
                  setAcknowledged();
                } catch {
                  /* ignore */
                }
              }
              onAcknowledge();
            }}
            className="mt-4 w-full bg-[color:var(--accent)] text-[color:var(--accent-ink)] font-semibold py-2.5 rounded hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {c.enter}
          </button>
        </div>
      </div>
    </div>
  );
}
