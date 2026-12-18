import os
from pathlib import Path

from dotenv import load_dotenv
from uagents_core.identity import Identity

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def require_seed(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"Missing {name}. Copy .env.example to .env and set unique random seeds.")
    return value


COORDINATOR_SEED = require_seed("COORDINATOR_SEED_PHRASE")
INTAKE_SEED = require_seed("INTAKE_SEED_PHRASE")
TRUST_SEED = require_seed("TRUST_SEED_PHRASE")

COORDINATOR_ADDRESS = Identity.from_seed(seed=COORDINATOR_SEED, index=0).address
INTAKE_ADDRESS = Identity.from_seed(seed=INTAKE_SEED, index=0).address
TRUST_ADDRESS = Identity.from_seed(seed=TRUST_SEED, index=0).address

DOORKNOCK_API_URL = os.getenv(
    "DOORKNOCK_API_URL",
    "https://doorknock-b3xki.sprites.app/api/brief",
)
