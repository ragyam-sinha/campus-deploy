import json
import re
from typing import Any, Dict, List

ENV_JS_RE = re.compile(r"(?:import\.meta\.env|process\.env)\.([A-Z][A-Z0-9_]{2,})")
ENV_PY_RE = re.compile(r"os\.(?:getenv|environ\.get)\([\"']([A-Z][A-Z0-9_]{2,})[\"']")


def validate_repository(repo_full_name: str, branch: str, files: Dict[str, str]) -> Dict[str, Any]:
    """Static + heuristic pre-build validator inspecting lightweight repo config files."""
    warnings: List[Dict[str, str]] = []
    missing_env_keys: List[str] = []
    tech_stack: List[str] = []

    detected = {
        "framework": "static",
        "type": "static",
        "install_cmd": "npm install",
        "build_cmd": "npm run build",
        "output_dir": "dist",
        "tech_stack": tech_stack,
    }

    pkg_raw = files.get("package.json")
    req_raw = files.get("requirements.txt")
    vite_raw = files.get("vite.config.js") or files.get("vite.config.ts") or ""

    if pkg_raw:
        try:
            pkg = json.loads(pkg_raw)
        except json.JSONDecodeError:
            pkg = {}
            warnings.append(
                {
                    "code": "INVALID_PACKAGE_JSON",
                    "title": "Invalid package.json syntax",
                    "message": "package.json could not be parsed as valid JSON.",
                    "fix": "Validate package.json before deploying.",
                }
            )

        deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
        scripts = pkg.get("scripts", {})

        if "vite" in deps:
            detected.update(
                {"framework": "vite", "type": "static", "build_cmd": "npm run build", "output_dir": "dist"}
            )
            tech_stack.append("Vite")
            if "react" in deps:
                tech_stack.append("React")
            if "tailwindcss" in deps:
                tech_stack.append("Tailwind CSS")
            if "base" not in vite_raw:
                warnings.append(
                    {
                        "code": "VITE_BASE_PATH",
                        "title": "Subpath base config not set in vite.config.js",
                        "message": "CampusDeploy AI automatically passes --base=/sites/{slug}/, or you can read process.env.VITE_BASE.",
                        "fix": "base: process.env.VITE_BASE || '/'",
                    }
                )
        elif "next" in deps:
            detected.update(
                {"framework": "nextjs", "type": "backend", "build_cmd": "npm run build", "output_dir": ".next"}
            )
            tech_stack.append("Next.js")
        elif "react-scripts" in deps:
            detected.update(
                {"framework": "cra", "type": "static", "build_cmd": "npm run build", "output_dir": "build"}
            )
            tech_stack.append("React (CRA)")
        elif "express" in deps or "fastify" in deps or "koa" in deps:
            detected.update(
                {"framework": "node", "type": "backend", "build_cmd": "", "output_dir": "."}
            )
            tech_stack.append("Node.js")
            if "express" in deps:
                tech_stack.append("Express")
            if "start" not in scripts:
                warnings.append(
                    {
                        "code": "MISSING_START_SCRIPT",
                        "title": "Missing `start` script in package.json",
                        "message": "Backend auto-containerization (Railpack) expects a `start` script.",
                        "fix": '"start": "node server.js"',
                    }
                )

        if "typescript" in deps:
            tech_stack.append("TypeScript")
        if detected["type"] == "static" and "build" not in scripts:
            warnings.append(
                {
                    "code": "MISSING_BUILD_SCRIPT",
                    "title": "No `build` script detected in package.json",
                    "message": "Static hosting requires a build command that outputs index.html.",
                    "fix": 'Add "build": "vite build" or set Output Directory to "." for plain HTML.',
                }
            )

    elif req_raw:
        lower_req = req_raw.lower()
        detected.update(
            {
                "framework": "python",
                "type": "backend",
                "install_cmd": "pip install -r requirements.txt",
                "build_cmd": "",
                "output_dir": ".",
            }
        )
        tech_stack.append("Python")
        if "fastapi" in lower_req:
            tech_stack.append("FastAPI")
            detected["framework"] = "fastapi"
            if "uvicorn" not in lower_req:
                warnings.append(
                    {
                        "code": "MISSING_UVICORN",
                        "title": "FastAPI listed without uvicorn",
                        "message": "Add uvicorn to requirements.txt so the container can start your ASGI server.",
                        "fix": "echo 'uvicorn[standard]' >> requirements.txt",
                    }
                )
        elif "django" in lower_req:
            tech_stack.append("Django")
            detected["framework"] = "django"
        elif "flask" in lower_req:
            tech_stack.append("Flask")
            detected["framework"] = "flask"

        if "torch" in lower_req:
            warnings.append(
                {
                    "code": "HEAVY_ML_DEP",
                    "title": "PyTorch detected on 512 MB free-tier container",
                    "message": "Full CUDA torch wheels can exceed RAM/disk limits (exit code 137).",
                    "fix": "Use CPU-only wheels or call a free hosted LLM API like Gemini.",
                }
            )
    else:
        warnings.append(
            {
                "code": "NO_MANIFEST",
                "title": "No package.json or requirements.txt found",
                "message": "Assuming plain static HTML/CSS/JS site in the root directory.",
                "fix": "Set Build Command empty and Output Directory to '.'",
            }
        )

    # Scan configs for referenced env variable keys
    combined = "\n".join(files.values())
    found_keys = sorted(set(ENV_JS_RE.findall(combined) + ENV_PY_RE.findall(combined)))
    ignored = {"NODE_ENV", "PORT", "BASE_URL", "MODE", "DEV", "PROD", "SSR"}
    missing_env_keys = [k for k in found_keys if k not in ignored][:12]

    detected["tech_stack"] = tech_stack or [detected["framework"]]
    return {
        "repo_full_name": repo_full_name,
        "branch": branch,
        "detected": detected,
        "warnings": warnings,
        "missing_env_keys": missing_env_keys,
        "rag_available": True,
    }
