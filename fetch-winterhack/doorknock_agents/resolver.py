from uagents.resolver import GlobalResolver, Resolver
from uagents_core.identity import parse_identifier

from doorknock_agents.config import COORDINATOR_ADDRESS, INTAKE_ADDRESS, TRUST_ADDRESS

LOCAL_SUBMIT_ENDPOINTS = {
    COORDINATOR_ADDRESS: "http://127.0.0.1:8020/submit",
    INTAKE_ADDRESS: "http://127.0.0.1:8031/submit",
    TRUST_ADDRESS: "http://127.0.0.1:8022/submit",
}


class LocalFirstResolver(Resolver):
    """Resolve the three co-located hackathon agents directly, with Almanac fallback."""

    def __init__(self):
        self._fallback = GlobalResolver()

    async def resolve(self, destination: str) -> tuple[str | None, list[str]]:
        _, _, address = parse_identifier(destination)
        endpoint = LOCAL_SUBMIT_ENDPOINTS.get(address or "")
        if address and endpoint:
            return address, [endpoint]
        return await self._fallback.resolve(destination)


def build_local_first_resolver() -> LocalFirstResolver:
    return LocalFirstResolver()
