import json
import unittest

from aiohttp import web
from aiohttp.test_utils import TestServer

from doorknock_agents.cards import meeting_intake_card, meeting_text_from_selection
from doorknock_agents.doorknock_client import compact_done, run_doorknock_brief
from doorknock_agents.followup import answer_followup, looks_like_new_brief_request
from doorknock_agents.formatting import compose_final_response
from doorknock_agents.intake import extract_meeting_request
from doorknock_agents.models import SharedAgentState
from doorknock_agents.trust import build_trust_report
from uagents_core.contrib.protocols.chat.cards import extract_card


def sample_done():
    return {
        "runId": "run-test",
        "briefing": {
            "headline": "Test headline",
            "tldr": "A concise useful brief.",
            "keyDevelopments": [
                {
                    "headline": "Development one",
                    "whyItMatters": "It matters",
                    "sourceUrls": ["https://example.com"],
                }
            ],
            "talkTrack": ["Open with this"],
            "discussionPoints": ["Ask this"],
        },
        "uncertain": [],
        "gate": {"pass": True, "score": 1, "findings": [], "verdictLine": "PASS — 1/1 developments source-traced"},
        "sources": ["https://example.com"],
        "sourceMeta": [],
        "freshness": [{"band": "fresh"}],
        "receipt": "abc1234567890",
    }


class IntakeTests(unittest.TestCase):
    def test_company_partnership(self):
        parsed = extract_meeting_request("I have a partnership meeting with Stripe tomorrow at 10am. Prepare me.")
        self.assertEqual(parsed["subject"], "Stripe")
        self.assertEqual(parsed["meetingAt"], "tomorrow at 10am")
        self.assertEqual(parsed["kind"], "partnership")
        self.assertFalse(parsed["missing"])

    def test_direct_person_name(self):
        parsed = extract_meeting_request("I am meeting Dario Amodei next Friday at 2pm for a sales call")
        self.assertEqual(parsed["subject"], "Dario Amodei")
        self.assertEqual(parsed["meetingAt"], "next friday at 2pm")
        self.assertEqual(parsed["kind"], "sales")

    def test_brief_me_on(self):
        parsed = extract_meeting_request("Brief me on OpenAI")
        self.assertEqual(parsed["subject"], "OpenAI")
        self.assertEqual(parsed["meetingAt"], "today")
        self.assertTrue(parsed["assumptions"])


class CardTests(unittest.TestCase):
    def test_meeting_intake_card_is_valid_and_selection_maps_to_text(self):
        card = extract_card(meeting_intake_card())
        self.assertIsNotNone(card)
        self.assertEqual(card.payload.fields[0].name, "subject")
        text = meeting_text_from_selection({
            "action": "submit_meeting_intake",
            "subject": "Stripe",
            "meeting_at": "tomorrow at 10am",
            "kind": "partnership",
            "notes": "pilot integration",
        })
        self.assertIn("Stripe", text)
        self.assertIn("tomorrow at 10am", text)
        self.assertIn("pilot integration", text)


class TrustAndFormattingTests(unittest.TestCase):
    def test_final_response_contains_trust_receipt(self):
        brief = sample_done()
        report = build_trust_report(brief)
        state = SharedAgentState(
            chat_session_id="session",
            query="query",
            user_sender_address="user",
            subject="Stripe",
            meeting_at="tomorrow at 10am",
            meeting_kind="partnership",
            brief_json=json.dumps(brief),
            trust_json=json.dumps(report),
            run_id="run-test",
        )
        response = compose_final_response(state)
        self.assertIn("Stripe", response)
        self.assertIn("PASS — 1/1", response)
        self.assertIn("abc1234567890", response)
        self.assertIn("https://doorknock-b3xki.sprites.app/?run=run-test", response)
        self.assertIn("Follow up in this chat", response)

    def test_followup_answers_from_completed_brief(self):
        brief = sample_done()
        report = build_trust_report(brief)
        state = SharedAgentState(
            chat_session_id="session",
            query="query",
            user_sender_address="user",
            subject="Stripe",
            brief_json=json.dumps(brief),
            trust_json=json.dumps(report),
        )
        self.assertIn("Opening talk track", answer_followup(state, "what should I say first?"))
        self.assertIn("Evidence posture", answer_followup(state, "what evidence do we have?"))
        self.assertFalse(looks_like_new_brief_request("what should I ask?"))
        self.assertTrue(looks_like_new_brief_request("new meeting with OpenAI tomorrow"))


class DoorknockClientTests(unittest.IsolatedAsyncioTestCase):
    async def test_sse_done_event_is_parsed(self):
        async def handler(request):
            response = web.StreamResponse(headers={"content-type": "text/event-stream"})
            await response.prepare(request)
            done = sample_done()
            await response.write(b'event: progress\ndata: {"stage":"scout"}\n\n')
            await response.write(("event: done\ndata: " + json.dumps(done) + "\n\n").encode())
            await response.write_eof()
            return response

        app = web.Application()
        app.router.add_post("/api/brief", handler)
        server = TestServer(app)
        await server.start_server()
        try:
            url = str(server.make_url("/api/brief"))
            result = await run_doorknock_brief({"subject": "Stripe"}, url=url, timeout_seconds=5)
            self.assertEqual(result["done"]["runId"], "run-test")
            self.assertEqual(compact_done(result["done"])["receipt"], "abc1234567890")
        finally:
            await server.close()

    async def test_sse_error_event_raises(self):
        async def handler(request):
            response = web.StreamResponse(headers={"content-type": "text/event-stream"})
            await response.prepare(request)
            await response.write(b'event: error\ndata: {"message":"upstream failed"}\n\n')
            await response.write_eof()
            return response

        app = web.Application()
        app.router.add_post("/api/brief", handler)
        server = TestServer(app)
        await server.start_server()
        try:
            url = str(server.make_url("/api/brief"))
            with self.assertRaisesRegex(RuntimeError, "upstream failed"):
                await run_doorknock_brief({"subject": "Stripe"}, url=url, timeout_seconds=5)
        finally:
            await server.close()


if __name__ == "__main__":
    unittest.main()
