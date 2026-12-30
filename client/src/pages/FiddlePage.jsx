import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import CodeMirror from '@uiw/react-codemirror';
import { html as htmlLang } from '@codemirror/lang-html';
import { css as cssLang } from '@codemirror/lang-css';
import { javascript as jsLang } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import {
  ArrowLeft,
  Save,
  Play,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  Monitor,
  Tablet,
  Smartphone,
  Terminal,
  Sparkles,
  Sun,
  Moon,
  X,
  Code2,
  Eye,
  RotateCcw,
  Download,
  Scissors,
  LayoutTemplate
} from 'lucide-react';
import { toast } from 'sonner';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { fiddleApi } from '../api/endpoints.js';
import { useTheme } from '../hooks/useTheme.jsx';
import { useAuth } from '../hooks/useAuth.jsx';

const DRAFT_KEY = 'apps_loader_fiddle_draft_v2';

const STARTER_TEMPLATES = {
  blank: {
    label: 'Blank',
    title: 'Blank App',
    html: '<main>\n  <h1>Hello World</h1>\n</main>',
    css: 'body { font-family: system-ui, sans-serif; padding: 2rem; }',
    js: ''
  },
  card: {
    label: 'Glass Card',
    title: 'Interactive Counter',
    html: `<div class="card">\n  <h1>Hello from Apps Loader</h1>\n  <p>Edit HTML, CSS, or JS — live preview updates instantly.</p>\n  <button id="btn">Clicked 0 times</button>\n</div>`,
    css: `body {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  font-family: system-ui, sans-serif;\n  background: linear-gradient(135deg, #1e1b4b, #4f46e5);\n  color: #fff;\n}\n.card {\n  background: rgba(255, 255, 255, 0.1);\n  backdrop-filter: blur(12px);\n  border: 1px solid rgba(255, 255, 255, 0.2);\n  border-radius: 1rem;\n  padding: 2rem;\n  text-align: center;\n}\nbutton {\n  margin-top: 1rem;\n  padding: 0.65rem 1.25rem;\n  border: 0;\n  border-radius: 0.5rem;\n  background: #22d3ee;\n  color: #0f172a;\n  font-weight: 700;\n  cursor: pointer;\n}`,
    js: `let count = 0;\nconst btn = document.getElementById('btn');\nbtn.addEventListener('click', () => {\n  count += 1;\n  btn.textContent = \`Clicked \${count} times\`;\n  console.log('Button clicked:', count);\n});`
  },
  canvas: {
    label: 'Canvas Spark',
    title: 'Canvas Animation',
    html: '<canvas id="c"></canvas>',
    css: 'body { margin: 0; overflow: hidden; background: #0f172a; } canvas { display: block; }',
    js: `const canvas = document.getElementById('c');\nconst ctx = canvas.getContext('2d');\nconst resize = () => { canvas.width = innerWidth; canvas.height = innerHeight; };\nresize(); addEventListener('resize', resize);\nconst dots = Array.from({ length: 45 }, () => ({\n  x: Math.random() * innerWidth, y: Math.random() * innerHeight,\n  vx: (Math.random() - 0.5) * 1.6, vy: (Math.random() - 0.5) * 1.6\n}));\nconst tick = () => {\n  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';\n  ctx.fillRect(0, 0, canvas.width, canvas.height);\n  dots.forEach((d) => {\n    d.x += d.vx; d.y += d.vy;\n    if (d.x < 0 || d.x > canvas.width) d.vx *= -1;\n    if (d.y < 0 || d.y > canvas.height) d.vy *= -1;\n    ctx.beginPath(); ctx.arc(d.x, d.y, 3, 0, Math.PI * 2);\n    ctx.fillStyle = '#22d3ee'; ctx.fill();\n  });\n  requestAnimationFrame(tick);\n};\ntick();`
  }
};

const DEFAULT_HTML = `<div class="card">
  <h1>Hello from Apps Loader</h1>
  <p>Edit HTML, CSS, or JS — live preview updates instantly.</p>
  <button id="btn">Clicked 0 times</button>
</div>`;

const DEFAULT_CSS = `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: system-ui, sans-serif;
  background: linear-gradient(135deg, #1e1b4b, #4f46e5);
  color: #fff;
}
.card {
  background: rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 1rem;
  padding: 2rem;
  text-align: center;
}
button {
  margin-top: 1rem;
  padding: 0.65rem 1.25rem;
  border: 0;
  border-radius: 0.5rem;
  background: #22d3ee;
  color: #0f172a;
  font-weight: 700;
  cursor: pointer;
}`;

const DEFAULT_JS = `let count = 0;
const btn = document.getElementById('btn');
btn.addEventListener('click', () => {
  count += 1;
  btn.textContent = \`Clicked \${count} times\`;
  console.log('Button clicked:', count);
});`;

const indentLines = (code, spaces) => {
  const pad = ' '.repeat(spaces);
  return (code || '')
    .split('\n')
    .map((line) => (line.trim() ? pad + line : line))
    .join('\n');
};

const composeCombined = ({ html, css, js, title }) => {
  const htmlVal = html || '';
  const cssVal = css || '';
  const jsVal = js || '';
  if (/^\s*<!DOCTYPE|^\s*<html/i.test(htmlVal)) {
    let out = htmlVal;
    if (cssVal.trim()) {
      const styleBlock = `<style>\n${indentLines(cssVal.trim(), 2)}\n</style>\n`;
      out = /<\/head>/i.test(out) ? out.replace(/<\/head>/i, `${styleBlock}</head>`) : styleBlock + out;
    }
    if (jsVal.trim()) {
      const scriptBlock = `<script>\n${indentLines(jsVal.trim(), 2)}\n</script>\n`;
      out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${scriptBlock}</body>`) : `${out}\n${scriptBlock}`;
    }
    return out;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${(title || 'Standalone App').replace(/[<>]/g, '')}</title>
  <style>
${indentLines(cssVal, 4)}
  </style>
</head>
<body>
${indentLines(htmlVal, 2)}
  <script>
${indentLines(jsVal, 4)}
  </script>
</body>
</html>`;
};

const splitCombined = (combined) => {
  let css = '';
  let js = '';
  let processed = combined.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_m, c) => {
    css += c.trim() + '\n\n';
    return '';
  });
  processed = processed.replace(/<script([^>]*)>([\s\S]*?)<\/script>/gi, (match, attrs, c) => {
    if (attrs && /\bsrc\s*=/i.test(attrs)) return match;
    js += c.trim() + '\n\n';
    return '';
  });
  const bodyMatch = processed.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const headMatch = processed.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  let html = processed;
  if (bodyMatch) {
    let headExtra = '';
    if (headMatch) {
      headExtra = headMatch[1]
        .replace(/<meta\s+charset=[^>]*>/gi, '')
        .replace(/<meta\s+name=["']viewport["'][^>]*>/gi, '')
        .replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '')
        .trim();
    }
    html = (headExtra ? headExtra + '\n\n' : '') + bodyMatch[1].trim();
  } else {
    html = processed.replace(/<!DOCTYPE html>/i, '').replace(/<\/?html[^>]*>/gi, '').trim();
  }
  return { html: html.trim(), css: css.trim(), js: js.trim() };
};

const CONSOLE_HOOK =
  '<script>(function(){function s(t,a){try{var m=Array.prototype.map.call(a,function(x){if(typeof x==="object"){try{return JSON.stringify(x)}catch(e){return String(x)}}return String(x)}).join(" ");parent.postMessage({type:"FIDDLE_CONSOLE",level:t,message:m,time:new Date().toLocaleTimeString()},"*")}catch(e){}}var l=console.log,w=console.warn,e=console.error;console.log=function(){s("log",arguments);l.apply(console,arguments)};console.warn=function(){s("warn",arguments);w.apply(console,arguments)};console.error=function(){s("error",arguments);e.apply(console,arguments)};window.addEventListener("error",function(ev){s("error",[ev.message+" (line "+ev.lineno+")"])})})();</script>';

const injectConsoleHook = (source) =>
  /<head[^>]*>/i.test(source)
    ? source.replace(/<head([^>]*)>/i, `<head$1>${CONSOLE_HOOK}`)
    : CONSOLE_HOOK + source;

const FiddlePage = () => {
  const { slug: routeSlug } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isDark, toggleTheme } = useTheme();
  const { user } = useAuth();

  const [tab, setTab] = useState('html');
  const [mobileView, setMobileView] = useState('editor'); // 'editor' | 'preview'
  const [currentSlug, setCurrentSlug] = useState(routeSlug || '');
  const [title, setTitle] = useState('Untitled Fiddle');
  const [html, setHtml] = useState(DEFAULT_HTML);
  const [css, setCss] = useState(DEFAULT_CSS);
  const [js, setJs] = useState(DEFAULT_JS);
  const [combined, setCombined] = useState('');
  const [combinedDirty, setCombinedDirty] = useState(false);

  const [loading, setLoading] = useState(Boolean(routeSlug));
  const [saving, setSaving] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveSlugInput, setSaveSlugInput] = useState('');
  const [saveTitleInput, setSaveTitleInput] = useState('');
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [formatting, setFormatting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [cursorInfo, setCursorInfo] = useState({ line: 1, col: 1 });

  const [viewport, setViewport] = useState('100%');
  const [srcdoc, setSrcdoc] = useState('');
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [logs, setLogs] = useState([]);
  const debounceRef = useRef(null);

  // Load existing project or restore local draft
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (routeSlug) {
        setLoading(true);
        try {
          const data = await fiddleApi.load(routeSlug);
          if (!active) return;
          setCurrentSlug(data.slug);
          setTitle(data.title || data.slug);
          setHtml(data.html || '');
          setCss(data.css || '');
          setJs(data.js || '');
          setCombinedDirty(false);
          setDirty(false);
        } catch (err) {
          toast.error(err.message || 'Could not load project');
          navigate('/dashboard', { replace: true });
        } finally {
          if (active) setLoading(false);
        }
      } else {
        setCurrentSlug('');
        setTitle('Untitled Fiddle');
        try {
          const saved = sessionStorage.getItem(DRAFT_KEY);
          if (saved) {
            const parsed = JSON.parse(saved);
            setHtml(parsed.html ?? DEFAULT_HTML);
            setCss(parsed.css ?? DEFAULT_CSS);
            setJs(parsed.js ?? DEFAULT_JS);
          }
        } catch {
          // ignore corrupted draft
        }
        setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [routeSlug, navigate]);

  // Listen for iframe console messages
  useEffect(() => {
    const onMessage = (e) => {
      if (e.data?.type === 'FIDDLE_CONSOLE') {
        setLogs((prev) => [...prev.slice(-99), { level: e.data.level, message: e.data.message, time: e.data.time }]);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Persist draft for new unsaved fiddles
  useEffect(() => {
    if (!currentSlug && !loading) {
      try {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ html, css, js }));
      } catch {
        // ignore quota errors
      }
    }
  }, [html, css, js, currentSlug, loading]);

  const runPreview = useCallback(() => {
    const rawSource = tab === 'combined' && combinedDirty
      ? combined
      : composeCombined({ html, css, js, title });
    setLogs([]);
    setSrcdoc(injectConsoleHook(rawSource));
  }, [tab, combinedDirty, combined, html, css, js, title]);

  // Debounced auto-preview
  useEffect(() => {
    if (loading) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      runPreview();
    }, 350);
    return () => clearTimeout(debounceRef.current);
  }, [html, css, js, combined, tab, combinedDirty, loading, runPreview]);

  // Sync between split tabs and Combined tab
  const handleTabSwitch = (nextTab) => {
    if (tab === 'combined' && nextTab !== 'combined' && combinedDirty) {
      const split = splitCombined(combined);
      setHtml(split.html);
      setCss(split.css);
      setJs(split.js);
      setCombinedDirty(false);
    }
    if (nextTab === 'combined') {
      setCombined(composeCombined({ html, css, js, title }));
      setCombinedDirty(false);
    }
    setTab(nextTab);
  };

  // Lazy-loaded Prettier format (only downloads Prettier when user clicks Format!)
  const handleFormat = useCallback(async () => {
    setFormatting(true);
    try {
      const [prettier, htmlPlugin, postcssPlugin, babelPlugin, estreePlugin] = await Promise.all([
        import('prettier/standalone'),
        import('prettier/plugins/html'),
        import('prettier/plugins/postcss'),
        import('prettier/plugins/babel'),
        import('prettier/plugins/estree')
      ]);
      const plugins = [htmlPlugin.default, postcssPlugin.default, babelPlugin.default, estreePlugin.default];
      if (tab === 'html') {
        setHtml(await prettier.format(html, { parser: 'html', plugins }));
      } else if (tab === 'css') {
        setCss(await prettier.format(css, { parser: 'css', plugins }));
      } else if (tab === 'js') {
        setJs(await prettier.format(js, { parser: 'babel', plugins }));
      } else {
        setCombined(await prettier.format(combined, { parser: 'html', plugins }));
        setCombinedDirty(true);
      }
      setDirty(true);
      toast.success('Formatted with Prettier');
    } catch (err) {
      toast.error(`Format error: ${err.message}`);
    } finally {
      setFormatting(false);
    }
  }, [tab, html, css, js, combined]);

  const handleSave = useCallback(
    async (slugArg, titleArg) => {
      if (user?.is_approved !== 1) {
        toast.error('Your account needs admin approval before saving.');
        return;
      }
      let nextHtml = html;
      let nextCss = css;
      let nextJs = js;
      if (tab === 'combined' && combinedDirty) {
        const split = splitCombined(combined);
        nextHtml = split.html;
        nextCss = split.css;
        nextJs = split.js;
        setHtml(nextHtml);
        setCss(nextCss);
        setJs(nextJs);
        setCombinedDirty(false);
      }

      setSaving(true);
      try {
        const res = await fiddleApi.save({
          slug: slugArg || currentSlug,
          title: (titleArg || title).trim() || 'Untitled Fiddle',
          html: nextHtml,
          css: nextCss,
          js: nextJs
        });
        setCurrentSlug(res.slug);
        setTitle(res.title);
        setDirty(false);
        setSaveModalOpen(false);
        sessionStorage.removeItem(DRAFT_KEY);
        window.history.replaceState(null, '', `/fiddle/${res.slug}`);
        queryClient.invalidateQueries({ queryKey: ['apps'] });
        queryClient.invalidateQueries({ queryKey: ['hub'] });
        toast.success(`Saved! Live at /sites/${res.slug}/`);
      } catch (err) {
        toast.error(err.message || 'Save failed');
      } finally {
        setSaving(false);
      }
    },
    [user, html, css, js, tab, combined, combinedDirty, currentSlug, title, queryClient]
  );

  const openSaveOrQuickSave = useCallback(() => {
    if (currentSlug) {
      handleSave(currentSlug, title);
    } else {
      setSaveTitleInput(title);
      setSaveSlugInput('');
      setSaveModalOpen(true);
    }
  }, [currentSlug, title, handleSave]);

  // Global keyboard shortcuts: Ctrl+S (save), Ctrl+Shift+F (format)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        openSaveOrQuickSave();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleFormat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openSaveOrQuickSave, handleFormat]);

  const handleCopyAll = async () => {
    const full = tab === 'combined' && combinedDirty
      ? combined
      : composeCombined({ html, css, js, title });
    try {
      await navigator.clipboard.writeText(full);
      setCopiedAll(true);
      toast.success('Copied standalone HTML!');
      setTimeout(() => setCopiedAll(false), 1600);
    } catch {
      toast.error('Clipboard copy failed');
    }
  };

  const handleClearAll = () => {
    setHtml('');
    setCss('');
    setJs('');
    setCombined('');
    setCombinedDirty(false);
    setDirty(true);
    setClearConfirmOpen(false);
    toast.info('Editor cleared');
  };

  const hasInlineTagsInHtml = useMemo(
    () =>
      tab === 'html' &&
      (/<style[^>]*>[\s\S]*?<\/style>/i.test(html) ||
        /<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i.test(html)),
    [tab, html]
  );

  const handleSplitHtmlTags = () => {
    const split = splitCombined(html);
    setHtml(split.html);
    setCss((prev) => [prev.trim(), split.css.trim()].filter(Boolean).join('\n\n'));
    setJs((prev) => [prev.trim(), split.js.trim()].filter(Boolean).join('\n\n'));
    setDirty(true);
    toast.success('Split inline <style> and <script> into CSS & JS tabs!');
  };

  const handleDownloadHtml = () => {
    const full = tab === 'combined' && combinedDirty ? combined : composeCombined({ html, css, js, title });
    const blob = new Blob([full], { type: 'text/html;charset=utf-8' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = `${currentSlug || 'fiddle'}.html`;
    a.click();
    URL.revokeObjectURL(dlUrl);
    toast.success('Downloaded standalone HTML');
  };

  const applyTemplate = (key) => {
    const tpl = STARTER_TEMPLATES[key];
    if (!tpl) return;
    setHtml(tpl.html);
    setCss(tpl.css);
    setJs(tpl.js);
    if (!currentSlug) setTitle(tpl.title);
    setCombinedDirty(false);
    setTab('html');
    setDirty(true);
    toast.info(`Loaded "${tpl.label}" template`);
  };

  const handleBack = () => {
    if (dirty) {
      setLeaveConfirmOpen(true);
    } else {
      navigate('/dashboard');
    }
  };

  const extensions = useMemo(() => {
    if (tab === 'css') return [cssLang()];
    if (tab === 'js') return [jsLang({ jsx: false })];
    return [htmlLang()];
  }, [tab]);

  const activeValue = tab === 'html' ? html : tab === 'css' ? css : tab === 'js' ? js : combined;
  const onEditorChange = (val) => {
    setDirty(true);
    if (tab === 'html') setHtml(val);
    else if (tab === 'css') setCss(val);
    else if (tab === 'js') setJs(val);
    else {
      setCombined(val);
      setCombinedDirty(true);
    }
  };

  const errorCount = logs.filter((l) => l.level === 'error').length;

  const editorPane = (
    <div className="h-full flex flex-col bg-base-100 overflow-hidden">
      {/* Tabs + Tools */}
      <div className="h-10 px-2 border-b border-base-200 flex items-center justify-between gap-2 bg-base-200/40 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-0.5 shrink-0">
          {[
            { key: 'html', label: 'HTML', dot: 'bg-orange-500' },
            { key: 'css', label: 'CSS', dot: 'bg-sky-500' },
            { key: 'js', label: 'JS', dot: 'bg-yellow-400' },
            { key: 'combined', label: 'All-in-One', dot: 'bg-emerald-500' }
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => handleTabSwitch(item.key)}
              className={`btn btn-xs gap-1.5 rounded-lg font-medium ${
                tab === item.key ? 'btn-primary shadow-xs' : 'btn-ghost text-base-content/65'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${item.dot}`} />
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {hasInlineTagsInHtml && (
            <button
              type="button"
              onClick={handleSplitHtmlTags}
              className="btn btn-secondary btn-outline btn-xs gap-1"
              title="Extract inline <style> and <script> into CSS and JS tabs"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Split Tags</span>
            </button>
          )}
          <div className="dropdown dropdown-end">
            <button type="button" tabIndex={0} className="btn btn-ghost btn-xs gap-1" title="Starter templates">
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Templates</span>
            </button>
            <ul
              tabIndex={0}
              className="dropdown-content menu bg-base-100 border border-base-300 rounded-xl z-40 mt-1 w-44 p-1 shadow-lg text-xs"
            >
              {Object.entries(STARTER_TEMPLATES).map(([key, tpl]) => (
                <li key={key}>
                  <button type="button" onClick={() => applyTemplate(key)}>
                    {tpl.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={handleFormat}
            disabled={formatting}
            className="btn btn-ghost btn-xs gap-1"
            title="Format code (Ctrl+Shift+F)"
          >
            {formatting ? (
              <span className="loading loading-spinner loading-xs" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-primary" />
            )}
            <span className="hidden sm:inline">Format</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="btn btn-ghost btn-xs btn-circle"
            title="Download standalone .html"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCopyAll}
            className="btn btn-ghost btn-xs gap-1"
            title="Copy standalone HTML file"
          >
            {copiedAll ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Copy All</span>
          </button>
          <button
            type="button"
            onClick={() => setClearConfirmOpen(true)}
            className="btn btn-ghost btn-xs text-error/80 hover:text-error"
            title="Clear editor"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* CodeMirror 6 */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <CodeMirror
          value={activeValue}
          height="100%"
          className="h-full"
          theme={isDark ? oneDark : 'light'}
          extensions={extensions}
          onChange={onEditorChange}
          onUpdate={(update) => {
            if (update.selectionSet || update.docChanged) {
              const pos = update.state.selection.main.head;
              const lineObj = update.state.doc.lineAt(pos);
              const nextCol = pos - lineObj.from + 1;
              setCursorInfo((prev) =>
                prev.line === lineObj.number && prev.col === nextCol
                  ? prev
                  : { line: lineObj.number, col: nextCol }
              );
            }
          }}
          basicSetup={{
            lineNumbers: true,
            foldGutter: true,
            highlightActiveLine: true,
            bracketMatching: true,
            closeBrackets: true,
            autocompletion: true,
            indentOnInput: true,
            tabSize: 2
          }}
        />
      </div>

      {/* Status Bar */}
      <div className="h-6 px-3 border-t border-base-200 bg-base-200/50 text-[10.5px] font-mono text-base-content/60 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <span>
            Ln {cursorInfo.line}, Col {cursorInfo.col}
          </span>
          <span>{activeValue.split('\n').length} lines</span>
          <span className="hidden sm:inline">{activeValue.length} chars</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="uppercase text-primary font-bold">{tab === 'combined' ? 'HTML+' : tab}</span>
          <span className={dirty ? 'text-warning font-semibold' : 'text-success'}>
            {dirty ? '● Unsaved' : '✓ Saved'}
          </span>
        </div>
      </div>
    </div>
  );

  const previewPane = (
    <div className="h-full flex flex-col bg-neutral-900 overflow-hidden">
      {/* Preview Toolbar */}
      <div className="h-10 px-3 border-b border-white/10 bg-neutral-900 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Preview</span>
          <div className="join ml-1 bg-neutral-800 p-0.5 rounded-lg">
            {[
              { size: '100%', Icon: Monitor, label: 'Desktop' },
              { size: '768px', Icon: Tablet, label: 'Tablet' },
              { size: '375px', Icon: Smartphone, label: 'Mobile' }
            ].map(({ size, Icon, label }) => (
              <button
                key={size}
                type="button"
                onClick={() => setViewport(size)}
                title={`${label} (${size})`}
                className={`btn btn-xs join-item border-0 h-6 min-h-0 px-2 ${
                  viewport === size ? 'bg-primary text-primary-content' : 'btn-ghost text-neutral-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setConsoleOpen((v) => !v)}
            className="btn btn-ghost btn-xs text-neutral-300 gap-1 font-mono"
          >
            <Terminal className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Console</span>
            <span className={`badge badge-xs ${errorCount > 0 ? 'badge-error' : 'badge-neutral'}`}>
              {logs.length}
            </span>
          </button>
          <button
            type="button"
            onClick={runPreview}
            className="btn btn-ghost btn-xs btn-circle text-neutral-300"
            title="Re-run preview"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sandboxed iframe (NO allow-same-origin!) */}
      <div className="flex-1 min-h-0 bg-neutral-950 flex items-center justify-center overflow-auto">
        <div
          className="h-full bg-white shadow-2xl transition-all duration-300"
          style={{ width: viewport, maxWidth: '100%' }}
        >
          <iframe
            title="Live Preview"
            srcDoc={srcdoc}
            sandbox="allow-scripts allow-modals"
            className="w-full h-full border-0 bg-white"
          />
        </div>
      </div>

      {/* Console Drawer */}
      {consoleOpen && (
        <div className="h-40 border-t border-white/10 bg-neutral-950 flex flex-col shrink-0">
          <div className="h-7 px-3 border-b border-white/10 flex items-center justify-between text-[11px] font-mono text-neutral-400">
            <span>Console Output</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setLogs([])} className="hover:text-error">
                Clear
              </button>
              <button type="button" onClick={() => setConsoleOpen(false)} className="hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1 font-mono text-xs">
            {logs.length === 0 ? (
              <div className="text-neutral-600 italic text-[11px]">
                No logs yet. Output from console.log() &amp; errors appear here.
              </div>
            ) : (
              logs.map((entry, idx) => (
                <div
                  key={idx}
                  className={`flex gap-2 px-2 py-0.5 rounded ${
                    entry.level === 'error'
                      ? 'bg-error/15 text-red-300'
                      : entry.level === 'warn'
                        ? 'bg-warning/15 text-amber-200'
                        : 'text-neutral-200'
                  }`}
                >
                  <span className="text-neutral-500 shrink-0 text-[10px]">{entry.time}</span>
                  <span className="break-all whitespace-pre-wrap">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-base-200">
        <span className="loading loading-spinner loading-md text-primary" />
      </div>
    );
  }

  return (
    <div className="h-dvh flex flex-col bg-base-100 text-base-content overflow-hidden">
      {/* Studio Top Bar */}
      <header className="h-14 px-3 sm:px-4 border-b border-base-200 bg-base-100 flex items-center justify-between gap-2 shrink-0 safe-top">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            className="btn btn-ghost btn-sm btn-circle"
            title="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm truncate max-w-[140px] sm:max-w-[260px]">{title}</span>
              {dirty && <span className="w-2 h-2 rounded-full bg-warning shrink-0" title="Unsaved changes" />}
            </div>
            <div className="text-[11px] font-mono text-base-content/50 truncate hidden sm:block">
              {currentSlug ? `/sites/${currentSlug}/` : 'Unsaved draft'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {currentSlug && (
            <a
              href={`/sites/${currentSlug}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-outline btn-info btn-xs sm:btn-sm gap-1.5"
              title="Open live public URL"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Live Link</span>
            </a>
          )}

          <button
            type="button"
            onClick={runPreview}
            className="btn btn-ghost btn-xs sm:btn-sm gap-1 hidden sm:inline-flex"
            title="Run preview"
          >
            <Play className="w-3.5 h-3.5 text-success" />
            Run
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="btn btn-ghost btn-circle btn-xs sm:btn-sm"
            title="Toggle editor theme"
          >
            {isDark ? <Sun className="w-4 h-4 text-warning" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={openSaveOrQuickSave}
            disabled={saving}
            className="btn btn-primary btn-xs sm:btn-sm gap-1.5 shadow-sm"
            title="Save (Ctrl+S)"
          >
            {saving ? <span className="loading loading-spinner loading-xs" /> : <Save className="w-3.5 h-3.5" />}
            {currentSlug ? 'Update' : 'Save'}
          </button>
        </div>
      </header>

      {/* Mobile View Switcher */}
      <div className="md:hidden flex border-b border-base-200 bg-base-200/40 p-1 gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setMobileView('editor')}
          className={`btn btn-xs flex-1 gap-1.5 ${mobileView === 'editor' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <Code2 className="w-3.5 h-3.5" /> Code
        </button>
        <button
          type="button"
          onClick={() => {
            setMobileView('preview');
            runPreview();
          }}
          className={`btn btn-xs flex-1 gap-1.5 ${mobileView === 'preview' ? 'btn-primary' : 'btn-ghost'}`}
        >
          <Eye className="w-3.5 h-3.5" /> Preview
        </button>
      </div>

      {/* Desktop Resizable Split Panes */}
      <div className="hidden md:flex flex-1 min-h-0">
        <PanelGroup direction="horizontal" autoSaveId="apps-loader-fiddle-split">
          <Panel defaultSize={50} minSize={25}>
            {editorPane}
          </Panel>
          <PanelResizeHandle className="w-1.5 bg-base-200 hover:bg-primary/50 transition-colors cursor-col-resize" />
          <Panel defaultSize={50} minSize={25}>
            {previewPane}
          </Panel>
        </PanelGroup>
      </div>

      {/* Mobile Single Pane */}
      <div className="md:hidden flex-1 min-h-0">
        {mobileView === 'editor' ? editorPane : previewPane}
      </div>

      {/* Save New Project Modal */}
      {saveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setSaveModalOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSave(saveSlugInput, saveTitleInput);
            }}
            className="w-full max-w-md rounded-2xl bg-base-100 border border-base-300 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Publish Fiddle</h3>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="btn btn-ghost btn-circle btn-xs"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                Project Title
              </span>
              <input
                type="text"
                required
                autoFocus
                value={saveTitleInput}
                onChange={(e) => setSaveTitleInput(e.target.value)}
                placeholder="My Cool App"
                className="input input-bordered input-sm w-full"
              />
            </label>
            <label className="form-control w-full">
              <span className="label-text text-xs font-semibold uppercase tracking-wider text-base-content/60 mb-1">
                URL Slug (optional)
              </span>
              <input
                type="text"
                value={saveSlugInput}
                onChange={(e) => setSaveSlugInput(e.target.value)}
                placeholder="auto-generated if empty"
                className="input input-bordered input-sm w-full font-mono text-xs"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSaveModalOpen(false)} className="btn btn-ghost btn-sm">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn btn-primary btn-sm gap-1.5">
                {saving && <span className="loading loading-spinner loading-xs" />}
                Save &amp; Publish
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={clearConfirmOpen}
        title="Clear all code?"
        description="This empties HTML, CSS, JS, and the All-in-One buffer."
        confirmLabel="Clear All"
        loading={false}
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={handleClearAll}
      />

      <ConfirmDialog
        open={leaveConfirmOpen}
        title="Discard unsaved changes?"
        description="You have unsaved edits in Code Studio. Leave without saving?"
        confirmLabel="Leave"
        confirmVariant="btn-warning"
        loading={false}
        onCancel={() => setLeaveConfirmOpen(false)}
        onConfirm={() => {
          setDirty(false);
          setLeaveConfirmOpen(false);
          navigate('/dashboard');
        }}
      />
    </div>
  );
};

export default FiddlePage;
