"""Build rkrs_lead_distribution into dist/widget.zip."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "shared" / "workforce"))
from pack_widget import pack

if __name__ == "__main__":
    pack(__file__, "distribution")
