import os
import subprocess
from pathlib import Path

run_dir = Path(__file__).resolve().parent
playwright = Path.home() / '.npm/_npx/705bc6b22212b352/node_modules/playwright'
subprocess.run(
    ['node', str(run_dir / 'browser_check.cjs')],
    env={**os.environ, 'PLAYWRIGHT_MODULE': str(playwright)},
    check=True,
)
