import { Redact } from "./Redact";
import { useMemo, useState } from "react";
import { Checkbox, Switch } from "@lib/react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "../store";
import { IconLock, IconWarning } from "./icons";

const reveal = {
  initial: { opacity: 0, height: 0 },
  animate: { opacity: 1, height: "auto" },
  exit: { opacity: 0, height: 0 },
  transition: { duration: 0.18 },
} as const;

function Row({ children, hint }: { children: React.ReactNode; hint: string }) {
  return (
    <div className="dp-opt">
      {children}
      <p className="dp-opt__hint dp-muted">{hint}</p>
    </div>
  );
}

function PasswordFields() {
  const s = useStore();
  const [show, setShow] = useState(false);
  const short = s.lockPw.length > 0 && s.lockPw.length < 8;
  const mismatch = s.lockPw2.length > 0 && s.lockPw !== s.lockPw2;
  return (
    <div className="dp-lock">
      <div className="dp-lock__row">
        <label className="dp-field__label" htmlFor="dp-pw1">
          Password
        </label>
        <input
          id="dp-pw1"
          className="dp-input"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          value={s.lockPw}
          onChange={(e) => s.setLockPw(e.target.value)}
          spellCheck={false}
          aria-describedby="dp-pw-msg"
        />
      </div>
      <div className="dp-lock__row">
        <label className="dp-field__label" htmlFor="dp-pw2">
          Type it again
        </label>
        <input
          id="dp-pw2"
          className="dp-input"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          value={s.lockPw2}
          onChange={(e) => s.setLockPw2(e.target.value)}
          spellCheck={false}
          aria-invalid={mismatch || undefined}
          aria-describedby="dp-pw-msg"
        />
      </div>
      <div className="dp-lock__foot">
        <Checkbox checked={show} onCheckedChange={setShow}>
          Show
        </Checkbox>
        <p id="dp-pw-msg" className="dp-field__msg" data-tone={mismatch ? "red" : short ? "orange" : undefined} aria-live="polite">
          {mismatch
            ? "The two passwords don't match."
            : short
              ? "Short passwords are easy to guess. 8 or more characters is safer."
              : "If you forget it, nobody — including DocPack — can open the file."}
        </p>
      </div>
    </div>
  );
}

/** "Before saving": the Phase 2 options shared by every export mode. */
export function OptionsPanel() {
  const s = useStore();
  const used = useMemo(() => [...new Set(s.pages.map((p) => p.src))].map((id) => s.sources[id]).filter(Boolean), [s.pages, s.sources]);
  const hasAttachments = used.some((x) => x!.flags.includes("attachments"));
  const hasScripts = used.some((x) => x!.flags.includes("active_content"));
  const hasPdfa = used.some((x) => x!.flags.includes("pdfa"));
  const shared = s.sharedLockSource;
  const differing = s.lockedSources.length > 1 && !shared;

  return (
    <fieldset className="dp-options">
      <legend className="dp-field__label">Before saving</legend>

      {((s.mode === "clean" && s.cleanable) || Object.keys(s.marks).length > 0) && <Redact />}
      <Row hint="Recognize English and Hindi on scanned pages. Pages with selectable text are skipped.">
        <Switch checked={s.ocr} onCheckedChange={s.setOcr}>Make scans searchable</Switch>
      </Row>
      <Row hint="Applies to each output. If the limit requires lower quality, you’ll see a preview before saving.">
        <label>File size limit (KB)
          <input className="dp-size-limit" type="number" min="1" max="1000000" placeholder="No limit"
            value={s.target || ""} onChange={e => s.setTarget(Math.max(0, Math.trunc(Number(e.target.value))))}/>
        </label>
        <div className="dp-redact-bar dp-presets">
          {[100,200,500,1000,2000,5000,10000,0].map(k =>
            <button type="button" key={k} aria-pressed={s.target===k} onClick={() => s.setTarget(k)}>
              {k >= 1000 ? k/1000 + " MB" : k ? k + " KB" : "Off"}
            </button>)}
        </div>
      </Row>
      <Row hint="Lossless: nothing is blurred or re-compressed, and every page is still checked pixel for pixel.">
        <Switch checked={s.compress} onCheckedChange={s.setCompress}>
          Make smaller
        </Switch>
      </Row>

      <Row hint="Author, software, dates, edit history and comment authors. The title stays.">
        <Switch checked={s.scrubInfo} onCheckedChange={s.setScrubInfo}>
          Remove hidden info
        </Switch>
      </Row>
      <AnimatePresence initial={false}>
        {s.scrubInfo && hasPdfa && (
          <motion.p key="pdfa" className="dp-opt__sub dp-small" data-tone="orange" {...reveal}>
            <IconWarning size={14} /> A PDF/A file loses its archive status when hidden info is removed.
          </motion.p>
        )}
        {(hasAttachments || hasScripts) && (
          <motion.div key="extras" className="dp-opt__sub" {...reveal}>
            {hasAttachments && (
              <Checkbox checked={s.scrubAttachments} onCheckedChange={s.setScrubAttachments}>
                Remove attached files
              </Checkbox>
            )}
            {hasScripts && (
              <Checkbox checked={s.scrubScripts} onCheckedChange={s.setScrubScripts}>
                Remove scripts <span className="dp-muted">(form totals may stop calculating)</span>
              </Checkbox>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <Row hint="AES-256. Anyone opening the file will need the password.">
        <Switch checked={s.lockOn} onCheckedChange={s.setLockOn}>
          Lock with password
        </Switch>
      </Row>
      <AnimatePresence initial={false}>
        {s.lockOn && (
          <motion.div key="lock" className="dp-opt__sub" {...reveal}>
            {shared && s.lockSame ? (
              <p className="dp-small dp-lock__same">
                <IconLock size={14} /> Same password as <bdi>{shared.name}</bdi>.{" "}
                <button type="button" className="dp-link" onClick={() => s.setLockSame(false)}>
                  Use a different password
                </button>
              </p>
            ) : (
              <>
                {differing && (
                  <p className="dp-small dp-muted">The locked files use different passwords. Type the one the new file should use.</p>
                )}
                {shared && (
                  <button type="button" className="dp-link dp-small" onClick={() => s.setLockSame(true)}>
                    Use the same password as {shared.name}
                  </button>
                )}
                <PasswordFields />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </fieldset>
  );
}
