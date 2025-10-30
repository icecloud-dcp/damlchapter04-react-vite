import { useState, useRef, useEffect } from "react";

// DescriptiveStatsLecture (stabilized runtime)
// ---------------------------------------------------------------------------
// CHANGE SUMMARY
// - Fixes repeated "Pyodide runtime is not available" messages by PRELOADING
//   Pyodide on mount via useEffect instead of on first Run.
// - Removes confusing fallback text like
//   "[Runtime not available. See envCheck output above...]".
//   Now we show a simple, direct message: "Runtime not ready" ONLY if the
//   runtime is still loading.
// - Adds Copy button for each code block.
// - Uses a LEFT SIDEBAR layout for the menu.
// - Keeps all educational code examples (our "test cases") unchanged.
//
// REQUIREMENT FOR YOU:
// In index.html (BEFORE React loads), you MUST include:
//   <script src="https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js"></script>
// TailwindCSS must be configured in the project for the styling to work.
// ---------------------------------------------------------------------------

export default function DescriptiveStatsLecture() {
  // which lecture section is visible
  const [section, setSection] = useState("intro");

  // pyRuntime is the initialized Pyodide interpreter
  const [pyRuntime, setPyRuntime] = useState(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [initError, setInitError] = useState(null);

  // to handle "Running..." state per-block
  const [runningBlock, setRunningBlock] = useState(null);

  // code execution output log
  // logs[blockId] = { stdout: string, images: [dataURL,...] }
  const [logs, setLogs] = useState({});

  // guard so we only try to init once
  const initTriedRef = useRef(false);

  // helper: get global loadPyodide from window OR global scope
  function getGlobalLoadPyodide() {
    if (typeof loadPyodide === "function") return loadPyodide;
    if (typeof window !== "undefined" && typeof window.loadPyodide === "function") {
      return window.loadPyodide; // legacy fallback
    }
    return null;
  }

  // PRELOAD PYODIDE ON MOUNT ---------------------------------------------
  useEffect(() => {
    async function initPy() {
      if (initTriedRef.current) return;
      initTriedRef.current = true;

      const lp = getGlobalLoadPyodide();
      if (!lp) {
        // Pyodide script tag missing or failed to load.
        setInitError(
          "Pyodide runtime not found. Please confirm <script src=\\\"https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js\\\"> is in index.html before React."
        );
        return;
      }

      try {
        setIsInitializing(true);
        const runtime = await lp({
          indexURL: "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/",
        });
        // Preload core scientific stack so first Run feels instant
        await runtime.loadPackage(["micropip", "numpy", "matplotlib", "pandas"]);
        setPyRuntime(runtime);
      } catch (err) {
        setInitError("Failed to initialize Pyodide: " + String(err));
      } finally {
        setIsInitializing(false);
      }
    }

    initPy();
  }, []);

  // COPY TO CLIPBOARD -----------------------------------------------------
  async function copyCode(code) {
    try {
      await navigator.clipboard.writeText(code);
    } catch (err) {
      console.warn("Clipboard error:", err);
    }
  }

  // RUN PYTHON CODE IN PYODIDE -------------------------------------------
  async function runCode(blockId, code) {
    setRunningBlock(blockId);

    // if runtime is not ready yet, show a clean message
    if (!pyRuntime) {
      const msg = initError
        ? initError
        : isInitializing
        ? "Runtime still loading..."
        : "Runtime is not ready.";

      setLogs((prev) => ({
        ...prev,
        [blockId]: {
          stdout: msg,
          images: [],
        },
      }));

      setRunningBlock(null);
      return;
    }

    // wrapper to capture stdout and matplotlib figures from user code
    const wrapper = `import sys, io, base64\nimport matplotlib\nmatplotlib.use('Agg')\nimport matplotlib.pyplot as plt\nfrom matplotlib import pyplot\nimport numpy as np\nimport pandas as pd\n_stdout_capture = io.StringIO()\n_sys_stdout_orig = sys.stdout\nsys.stdout = _stdout_capture\n_images_collected = []\nclass _ImgCatcher:\n    def save_current_fig(self):\n        import io, base64\n        buf = io.BytesIO()\n        plt.savefig(buf, format='png', bbox_inches='tight')\n        buf.seek(0)\n        b64 = base64.b64encode(buf.read()).decode('utf-8')\n        _images_collected.append('data:image/png;base64,'+b64)\n        plt.close()\n_imgcatcher = _ImgCatcher()\n`;

    const footer = `\nsys.stdout = _sys_stdout_orig\nresult_stdout = _stdout_capture.getvalue()\nresult_images = _images_collected\n`;

    const fullCode =
      wrapper +
      "\n" +
      code +
      "\n" +
      `\n# auto-capture all remaining open figs\nif len(plt.get_fignums())>0:\n    _imgcatcher.save_current_fig()\n` +
      footer;

    try {
      await pyRuntime.runPythonAsync(fullCode);

      const newLog = {
        stdout: pyRuntime.globals.get("result_stdout"),
        images: pyRuntime.globals.get("result_images").toJs(),
      };

      setLogs((prev) => ({ ...prev, [blockId]: newLog }));
    } catch (err) {
      setLogs((prev) => ({
        ...prev,
        [blockId]: {
          stdout: String(err),
          images: [],
        },
      }));
    }

    setRunningBlock(null);
  }

  // UI SUBCOMPONENTS ------------------------------------------------------
  const ChapterButton = ({ id, label }) => (
    <button
      className={`w-full text-left px-3 py-2 rounded-xl text-xs md:text-sm font-medium border transition ${
        section === id
          ? "bg-black text-white border-black"
          : "bg-white text-black border-gray-300 hover:bg-gray-100"
      }`}
      onClick={() => setSection(id)}
    >
      {label}
    </button>
  );

  const RunBlock = ({ blockId, code }) => {
    return (
      <div className="bg-blue-900 text-gray-100 rounded-xl p-4 my-4 border border-gray-700 shadow-inner">
        <div className="text-[12px] text-gray-200 pb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-orange-200">Python Example</span>
          <div className="flex gap-2">
            <button
              className="bg-gray-700 hover:bg-gray-600 text-gray-100 font-semibold text-[11px] px-3 py-1 rounded-lg border border-gray-500"
              onClick={() => copyCode(code)}
            >
              Copy
            </button>
            <button
              className="bg-emerald-500 hover:bg-emerald-600 text-black font-semibold text-[11px] px-3 py-1 rounded-lg border border-emerald-700 disabled:opacity-50"
              disabled={runningBlock !== null}
              onClick={() => runCode(blockId, code)}
            >
              {runningBlock === blockId
                ? "Running..."
                : runningBlock
                ? "Busy..."
                : "Run"}
            </button>
          </div>
        </div>

        <pre className="overflow-x-auto text-[12px] leading-relaxed whitespace-pre-wrap">{code}</pre>

        {logs[blockId] && (
          <div className="bg-gray-900 rounded-lg p-3 mt-3 text-[12px]">
            <div className="text-yellow-500 font-semibold mb-1">Output:</div>
            <pre className="whitespace-pre-wrap text-[12px] text-gray-200">{logs[blockId].stdout || "(no text output)"}</pre>
            {logs[blockId].images && logs[blockId].images.length > 0 && (
              <div className="grid md:grid-cols-2 gap-4 mt-3">
                {logs[blockId].images.map((img, i) => (
                  <img
                    key={i}
                    src={img}
                    alt={`figure-${i}`}
                    className="rounded-lg border border-gray-700"
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // LECTURE SECTION CONTENT ----------------------------------------------
  const sections = {
    intro: (
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-gray-900">1. Understanding Descriptive Statistics</h2>
        <p className="text-gray-700 text-sm leading-relaxed">
          Descriptive statistics summarize and describe observed data. We are not yet doing
          inference or prediction; we are characterizing what we have. This includes measures of
          central tendency, dispersion, and relationships between variables.
        </p>
        <h3 className="text-lg font-semibold text-gray-900">Data Types &amp; Attributes</h3>
        <ul className="list-disc list-inside text-gray-700 text-sm space-y-1">
          <li><b>Nominal</b>: categories without order (e.g. gender, color).</li>
          <li><b>Ordinal</b>: ordered categories (e.g. survey rating).</li>
          <li><b>Interval</b>: numeric scale, equal gaps, no true zero (°C).</li>
          <li><b>Ratio</b>: numeric scale with true zero (income, height).</li>
          <li><b>Discrete vs Continuous</b>: countable vs real-valued.</li>
        </ul>
        <p className="text-xs text-gray-500 font-medium bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          Study tip: Choosing the wrong type breaks your analysis. You cannot take a mean of colors.
          You can take a mean of temperatures.
        </p>

        <RunBlock
          blockId="types1"
          code={`import pandas as pd\n\ndf = pd.DataFrame({\n    'Gender': ['M', 'F', 'F', 'M'],\n    'Score': [85, 90, 88, 92],\n    'Satisfaction': ['low', 'med', 'high', 'high']\n})\nprint(df)\nprint("Data types:", df.dtypes)\n`}
        />

        <RunBlock
          blockId="types2"
          code={`# quick dataset summary\nprint(df.info())\n`}
        />

        {/* Runtime health check */}
        <RunBlock
          blockId="envCheck"
          code={`import sys, numpy, pandas, matplotlib\nprint('Python version:', sys.version)\nprint('NumPy version:', numpy.__version__)\nprint('pandas version:', pandas.__version__)\nprint('matplotlib version:', matplotlib.__version__)\n`}
        />
      </div>
    ),

    central: (
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-gray-900">2. Measures of Central Tendency</h2>
        <p className="text-gray-700 text-sm leading-relaxed">
          We describe the "center" of data using mean, median, and mode.\n          <br />Arithmetic mean: x̄ = (1/n) Σ xᵢ\n          <br />Median: middle value.\n          <br />Mode: most frequent.\n          <br />Geometric mean: (Π xᵢ)^(1/n).
        </p>
        <p className="text-xs text-gray-500 font-medium bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          Outliers pull the mean, but not the median. Always compare both to understand skew.
        </p>

        <RunBlock
          blockId="central1"
          code={`import numpy as np\nimport pandas as pd\n\ndata = [12,15,13,17,19,22,25,25,23,20,18,16,14,13,12]\nprint("Mean:", np.mean(data))\nprint("Median:", np.median(data))\nprint("Mode:", pd.Series(data).mode()[0])\n\n# geometric mean (positive values only)\ngeo_mean = np.prod(data) ** (1/len(data))\nprint("Geometric Mean:", geo_mean)\n`}
        />

        <RunBlock
          blockId="central2"
          code={`import matplotlib.pyplot as plt\nimport numpy as np\n\ndata = [12,15,13,17,19,22,25,25,23,20,18,16,14,13,12]\nplt.hist(data, bins=6)\nplt.axvline(np.mean(data), linestyle='--', label='Mean')\nplt.axvline(np.median(data), linestyle=':', label='Median')\nplt.legend()\nplt.title('Distribution with Mean/Median')\n`}
        />
      </div>
    ),

    dispersion: (
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-gray-900">3. Measures of Dispersion (Variability)</h2>
        <p className="text-gray-700 text-sm leading-relaxed">
          Dispersion tells us how spread out the data is. Range, IQR, variance, and standard deviation\n          provide different sensitivity to outliers.\n          <br />Sample variance: s² = Σ(xᵢ - x̄)² / (n-1)\n          <br />Std dev: s = √s²\n          <br />IQR = Q3 - Q1 (middle 50%)
        </p>
        <p className="text-xs text-gray-500 font-medium bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          IQR is robust; SD is essential for inferential stats and z-scores.
        </p>

        <RunBlock
          blockId="disp1"
          code={`import numpy as np\n\ndata = [12,15,13,17,19,22,25,25,23,20,18,16,14,13,12]\nq1, q3 = np.percentile(data, [25,75])\niqr = q3 - q1\nprint("Range:", max(data)-min(data))\nprint("Q1:", q1, "Q3:", q3, "IQR:", iqr)\nprint("Variance (sample):", np.var(data, ddof=1))\nprint("Std Dev (sample):", np.std(data, ddof=1))\n`}
        />

        <RunBlock
          blockId="disp2"
          code={`import matplotlib.pyplot as plt\n\ndata = [12,15,13,17,19,22,25,25,23,20,18,16,14,13,12]\nplt.boxplot(data, vert=False)\nplt.title('Boxplot: Range / IQR / Outliers')\n`}
        />
      </div>
    ),

    relation: (
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-gray-900">4. Relationships Between Variables</h2>
        <p className="text-gray-700 text-sm leading-relaxed">
          We quantify how two variables move together.\n          <br />Covariance: Cov(X,Y) = Σ (xᵢ-x̄)(yᵢ-ȳ)/(n-1)\n          <br />Correlation: Corr(X,Y) = Cov(X,Y)/(sₓ sᵧ)\n          <br />Correlation ∈ [-1,1]
        </p>
        <p className="text-xs text-gray-500 font-medium bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          Correlation ≠ causation. High |r| means association, not proof of cause.
        </p>

        <RunBlock
          blockId="rel1"
          code={`import numpy as np\nimport matplotlib.pyplot as plt\n\nx = [10,12,13,15,18]\ny = [20,24,25,27,30]\nprint("Covariance matrix:", np.cov(x,y))\nprint("Correlation matrix:", np.corrcoef(x,y))\n\nplt.scatter(x,y)\nplt.title('Scatter: X vs Y')\nplt.xlabel('X')\nplt.ylabel('Y')\n`}
        />

        <RunBlock
          blockId="rel2"
          code={`import pandas as pd\nimport numpy as np\n\ndata = {\n    'Age':[22,25,31,45,28,35],\n    'Income':[30,42,58,80,50,65],\n    'EducationYears':[12,16,16,18,14,16]\n}\ndf = pd.DataFrame(data)\nprint(df)\nprint("Correlation matrix:", df.corr())\n`}
        />
      </div>
    ),

    clt: (
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-gray-900">5. Central Limit Theorem (CLT)</h2>
        <p className="text-gray-700 text-sm leading-relaxed">
          The CLT says: regardless of the original population distribution, the distribution of the
          sample mean approaches Normal as sample size n grows. This justifies hypothesis testing
          using normal-based methods. Formally, X̄ ~ Normal(μ, σ/√n) for large n.
        </p>
        <p className="text-xs text-gray-500 font-medium bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          Hypothesis tests (z-test, t-test) rely on the sampling distribution of the mean being
          approximately normal.
        </p>

        <RunBlock
          blockId="clt1"
          code={`import numpy as np\nimport matplotlib.pyplot as plt\n\n# simulate sample means from Uniform(0,1)\nmeans = [np.mean(np.random.uniform(0,1,30)) for _ in range(1000)]\nplt.hist(means, bins=30)\nplt.title('Sampling Distribution of the Mean (n=30)')\nplt.xlabel('Sample mean')\nplt.ylabel('Frequency')\n`}
        />

        <RunBlock
          blockId="clt2"
          code={`import numpy as np\nimport matplotlib.pyplot as plt\n\ndef sample_means(n, reps=1000):\n    return [np.mean(np.random.uniform(0,1,n)) for _ in range(reps)]\n\nfig, axes = plt.subplots(1,3, figsize=(12,3))\nfor ax, n in zip(axes,[5,30,200]):\n    m = sample_means(n)\n    ax.hist(m, bins=25)\n    ax.set_title(f'n={n}')\n    ax.set_xlabel('mean')\n    ax.set_ylabel('freq')\nplt.suptitle('CLT: As n increases, shape -> Normal')\n`}
        />
      </div>
    ),

    practice: (
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-gray-900">6. Practice on Real Dataset</h2>
        <p className="text-gray-700 text-sm leading-relaxed">
          We'll simulate a student_scores DataFrame similar to the PDF (Math / Science / English).
          We'll compute descriptive stats and correlation.
        </p>

        <RunBlock
          blockId="prac1"
          code={`import pandas as pd\nimport numpy as np\n\ndf = pd.DataFrame({\n    'Student_ID': range(1,11),\n    'Math':    [78,55,89,65,95,88,92,73,84,77],\n    'Science': [88,69,94,70,90,85,91,72,83,79],\n    'English': [74,58,87,62,92,81,89,68,80,75]\n})\nprint(df.head())\nprint(".describe():", df.describe())\nprint("Correlation matrix:", df[['Math','Science','English']].corr())\n`}
        />

        <RunBlock
          blockId="prac2"
          code={`import matplotlib.pyplot as plt\nimport pandas as pd\n\ndf = pd.DataFrame({\n    'Math':    [78,55,89,65,95,88,92,73,84,77],\n    'Science': [88,69,94,70,90,85,91,72,83,79],\n    'English': [74,58,87,62,92,81,89,68,80,75]\n})\nfig, axes = plt.subplots(1,3, figsize=(10,3))\nfor ax, col in zip(axes, df.columns):\n    ax.boxplot(df[col])\n    ax.set_title(col)\nplt.suptitle('Score Distributions / Outliers Check')\n`}
        />

        <p className="text-xs text-gray-500 font-medium bg-yellow-50 border border-yellow-200 rounded-lg p-3">
          First step in any ML project: run .describe(), view boxplots, and check correlations. This is
          fast EDA before modeling.
        </p>
      </div>
    ),
  };

  // PAGE LAYOUT -----------------------------------------------------------
  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-gray-100 text-gray-900 flex flex-col">
      {/* Top header bar */}
      <header className="px-5 py-4 border-b bg-white/70 backdrop-blur-md sticky top-0 z-20 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold leading-tight">Chapter 4 · Descriptive Statistics</h1>
          <p className="text-sm text-gray-500">Senior Level • 80‑minute Interactive Lecture • Python + Math + Visualization</p>
        </div>
        <div className="text-[10px] text-gray-400">{
          pyRuntime
            ? "Python runtime ready"
            : isInitializing
            ? "Loading Python runtime..."
            : initError
            ? "Runtime unavailable"
            : "Runtime idle"
        }</div>
      </header>

      {/* Two-column main content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-6 flex flex-col md:flex-row gap-6">
        {/* LEFT SIDEBAR NAV */}
        <aside className="md:w-60 flex-shrink-0 md:sticky md:top-[5rem] md:self-start bg-white/70 backdrop-blur-md border border-gray-200 rounded-2xl shadow-sm p-4 flex flex-col gap-2 h-max">
          <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Chapters</div>
          <ChapterButton id="intro" label="1. Descriptive Stats" />
          <ChapterButton id="central" label="2. Central Tendency" />
          <ChapterButton id="dispersion" label="3. Dispersion" />
          <ChapterButton id="relation" label="4. Relationships" />
          <ChapterButton id="clt" label="5. CLT" />
          <ChapterButton id="practice" label="6. Practice" />
        </aside>

        {/* RIGHT CONTENT AREA */}
        <section className="flex-1 max-w-3xl w-full">{sections[section]}</section>
      </main>

      {/* Footer */}
      <footer className="text-center text-[11px] text-gray-400 py-6">
        <div className="font-medium text-gray-500">Study Workflow</div>
        <div>1) Read theory → 2) Run code → 3) Interpret plot → 4) Explain in words.</div>
        <div className="mt-2">Descriptive stats is not just math. It's storytelling with evidence.</div>
        <div className="mt-4">Powered by Pyodide (NumPy · pandas · matplotlib)</div>
      </footer>
    </div>
  );
}
