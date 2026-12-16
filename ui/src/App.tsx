import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button, Dialog, SegmentedControl, Tooltip } from "@lib/react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "./store";
import { DropZone, FilesPanel } from "./components/Files";
import { Editor } from "./components/Editor";
import { Prepare } from "./components/Prepare";
import { Convert } from "./components/Convert";
import { PageGrid } from "./components/PageGrid";
import { ExportPanel, JobDialog } from "./components/Export";
import { IconAuto, IconMoon, IconPlus, IconPower, IconShield, IconSun, LogoMark } from "./components/icons";

type Theme = "auto" | "light" | "dark";
const THEME_KEY = "docpack.theme";

function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const v = localStorage.getItem(THEME_KEY);
      return v === "light" || v === "dark" ? v : "auto";
    } catch {
      return "auto";
    }
  });
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "auto") root.removeAttribute("data-lk-theme");
    else root.setAttribute("data-lk-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* the choice just won't persist */
    }
  }, [theme]);
  return [theme, setTheme];
}

const PAGE_DRAG = "application/x-docpack-pages";

export function App() {
  const s = useStore();
  const [theme, setTheme] = useTheme();
  const [confirmStop, setConfirmStop] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [launch,run]=useState({edit:0,prepare:0,convert:0});
  const [query,find]=useState("");
  const [help,shortcuts]=useState(false);
  const tools=[
    ["edit","Edit PDF","Fill forms, replace text, crop, sign and add bookmarks"],
    ["prepare","Prepare for submission","Clean scans, resize photos and check portal limits"],
    ["convert","Convert files","PDF, Office, Markdown, images, compare and inspect"],
    ["files","Organise PDFs","Merge, split, compress, OCR, redact and protect"]
  ] as const;
  const keywords={edit:"annotation notes drawing highlights underline signatures sessions recent templates repair recovery headers footers page numbers",files:"redaction arrange rotate password encrypt",prepare:"remove background signature deskew grayscale",convert:"batch folder workflow spreadsheet differences visual revision"};
  const matches=tools.filter(t=>(t.join(" ")+" "+keywords[t[0]]).toLowerCase().includes(query.trim().toLowerCase()));
  function start(key:typeof tools[number][0]){
    if(key==="files")void s.addViaPicker();
    else run(old=>({...old,[key]:old[key]+1}));
  }
  const depth = useRef(0);
  const empty = s.sourceOrder.length === 0;

  const isFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files") && !e.dataTransfer.types.includes(PAGE_DRAG);

  if (s.stopped) {
    return (
      <main className="dp-stopped">
        <div className="dp-card lk-glass">
          <LogoMark size={44} />
          <h1>DocPack has stopped</h1>
          <p>You can close this tab. Open DocPack again any time.</p>
        </div>
      </main>
    );
  }

  return (
    <div
      className="dp-app"
      onDragEnter={(e) => {
        if (!isFiles(e)) return;
        depth.current += 1;
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!isFiles(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDragOver={(e) => isFiles(e) && e.preventDefault()}
      onDrop={(e) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        void s.addDropped(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="dp-backdrop" aria-hidden="true" />
      <header className="dp-header lk-glass">
        <div className="dp-brand">
          <LogoMark />
          <div>
            <h1 className="dp-brand__name">DocPack</h1>
            <p className="dp-brand__tag">Offline PDF workbench</p>
          </div>
        </div>
        <div className="dp-header__status">
          <Tooltip label="DocPack makes no internet connections. Files are read on this PC and results are saved on this PC.">
            <span className="dp-pill" data-tone="green" tabIndex={0}>
              <IconShield size={14} /> 100% offline · originals never changed
            </span>
          </Tooltip>
        </div>
        <div className="dp-header__actions">
          <Editor launch={launch.edit}/>
          <Prepare launch={launch.prepare}/>
          <Convert launch={launch.convert}/>
          <a className="manual-link" href="/manual" target="_blank" rel="noopener noreferrer">User manual</a>
          <Button variant="plain" aria-label="Keyboard shortcuts" onClick={()=>shortcuts(true)}>?</Button>
          <Dialog open={help} onOpenChange={shortcuts} title="Keyboard shortcuts">
            <div className="wf"><h3>Page grid</h3>
              <p>Enter opens a page. R rotates it. Delete removes it. Alt + Left or Right moves it.</p>
              <h3>Viewer</h3><p>Arrow keys change pages. Ctrl + F searches text. Ctrl + scroll zooms. Esc closes the viewer.</p>
              <h3>Editor</h3><p>With the page focused, Ctrl + Z undoes a mark and Ctrl + Y restores it.</p>
            </div>
          </Dialog>
          {!empty && (
            <Button variant="tinted" tone="gray" magnetic={false} onClick={() => void s.clearAll()} disabled={s.job?.status === "running"}>
              Start over
            </Button>
          )}
          {!empty && (
            <Button variant="tinted" magnetic={false} leadingIcon={<IconPlus size={16} />} onClick={() => void s.addViaPicker()} loading={s.adding} loadingLabel="Adding">
              Add files
            </Button>
          )}
          <SegmentedControl<Theme>
            aria-label="Appearance"
            size="sm"
            iconOnly
            value={theme}
            onValueChange={setTheme}
            options={[
              { value: "auto", label: "Match system", icon: <IconAuto size={16} /> },
              { value: "light", label: "Light", icon: <IconSun size={16} /> },
              { value: "dark", label: "Dark", icon: <IconMoon size={16} /> },
            ]}
          />
          <Tooltip label="Stop DocPack">
            <Button variant="tinted" tone="red" iconOnly aria-label="Stop DocPack" onClick={() => setConfirmStop(true)}>
              <IconPower />
            </Button>
          </Tooltip>
        </div>
      </header>

      <main className="dp-main">
        <AnimatePresence mode="wait" initial={false}>
          {empty ? (
            <motion.div key="empty" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.25 }}>
              <section className="dp-launch">
                <input className="dp-input" type="search" aria-label="Search tools" placeholder="Search tools" value={query}
                  onChange={e=>find(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&matches[0])start(matches[0][0]);}}/>
                <div>{matches.map(([key,title,hint])=><button key={key} onClick={()=>start(key)}>
                  <strong>{title}</strong><span>{hint}</span></button>)}
                  {!matches.length&&<p>No matching tools. Try “scan” or “merge”.</p>}</div>
              </section>
              <DropZone />
            </motion.div>
          ) : (
            <motion.div key="bench" className="dp-bench" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
              <aside className="dp-side">
                <FilesPanel />
                {s.pages.length > 0 && <ExportPanel />}
              </aside>
              <div className="dp-work">
                {s.pages.length > 0 ? (
                  <PageGrid />
                ) : (
                  <section className="dp-card lk-glass dp-nopages">
                    <h2>No pages on the workbench</h2>
                    <p className="dp-muted">Unlock or include a file on the left, or add more files.</p>
                  </section>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <footer className="dp-footer">Everything runs on this PC. No internet, no accounts, no telemetry.</footer>

      <AnimatePresence>
        {dragging && (
          <motion.div className="dp-dropveil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-hidden="true">
            <motion.div className="dp-dropveil__box lk-glass" initial={{ scale: 0.94 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 22 }}>
              <IconPlus size={28} />
              <strong>Drop to add</strong>
              <span className="dp-muted">Dropped files are copied into DocPack's private folder for this session. Use Add files to work on them in place.</span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <JobDialog />

      <Dialog
        open={confirmStop}
        onOpenChange={setConfirmStop}
        title="Stop DocPack?"
        description={s.job?.status === "running" ? "The export in progress will stop and nothing from it will be saved." : "This closes DocPack. Unsaved work will be lost. Your downloads and saved sessions will stay on disk."}
        width={420}
        footer={
          <>
            <Button variant="plain" magnetic={false} data-autofocus onClick={() => setConfirmStop(false)}>
              Keep running
            </Button>
            <Button
              variant="destructive"
              magnetic={false}
              onClick={() => {
                setConfirmStop(false);
                void s.stop();
              }}
            >
              Stop
            </Button>
          </>
        }
      />
    </div>
  );
}
