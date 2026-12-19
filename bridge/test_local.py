import io
import json
import os
import unittest
import urllib.request
from email.message import Message
from unittest.mock import Mock, patch
from urllib.response import addinfourl

# Simulate system proxy configuration before the bridge builds its opener.
with patch.object(urllib.request, 'getproxies', return_value={'http': 'http://proxy.invalid:8080'}):
    import habblaud_hermes as bridge


EVENTS = '/api/hermes/events'
LOCAL = 'http://127.0.0.1:4747'
APPROVAL = {'session_id': 'demo', 'session_key': 'test', 'command': 'example'}


class LocalBridgeTest(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {'http_proxy': 'http://proxy.invalid:8080'}, clear=True)
        env.start()
        self.addCleanup(env.stop)
        bypass = patch.object(urllib.request, 'proxy_bypass', return_value=False)
        bypass.start()
        self.addCleanup(bypass.stop)
        transport = patch.object(urllib.request.AbstractHTTPHandler, 'do_open', autospec=True)
        self.http = transport.start()
        self.addCleanup(transport.stop)

    def event(self):
        queue = Mock()
        queue.get.side_effect = [{'event': 'idle'}, StopIteration]
        with patch.object(bridge, '_queue', queue), self.assertRaises(StopIteration):
            bridge._worker_loop()
        queue.task_done.assert_called_once_with()

    def reply(self, data, code=200, location=None):
        headers = Message()
        if location:
            headers['Location'] = location
        resp = addinfourl(io.BytesIO(json.dumps(data).encode()), headers, LOCAL, code)
        setattr(resp, 'msg', 'mock')  # HTTPHandler responses carry an HTTP reason phrase.
        return resp

    def test_allowed(self):
        self.assertEqual(bridge._url(), LOCAL + EVENTS)
        for host, expected in [('localhost', '127.0.0.1'), ('127.1.2.3:65535', '127.1.2.3:65535')]:
            os.environ['HABBLAUD_BRIDGE_URL'] = 'http://' + host + EVENTS
            self.assertEqual(bridge._url(), 'http://' + expected + EVENTS)

    def test_rejected_before_transport(self):
        for url in ['http://' + host + EVENTS for host in (
            'example.invalid', '192.0.2.1', '[::1]', 'user@localhost', '127.1',
            '127.0.0.256', 'localhost:', 'localhost:0', 'localhost:65536',
        )] + ['https://localhost' + EVENTS, LOCAL + '/', LOCAL + EVENTS + '?', LOCAL + EVENTS + '#']:
            with self.subTest(url=url):
                os.environ['HABBLAUD_BRIDGE_URL'] = url
                self.event()
                bridge._approval_bridge(APPROVAL, None)
                self.http.assert_not_called()

    def test_requests_ignore_proxy(self):
        os.environ['HABBLAUD_BRIDGE_URL'] = 'http://localhost:4747' + EVENTS
        self.http.side_effect = [self.reply({}), self.reply({'id': 'test'}), self.reply({'status': 'expired'})]
        self.event()
        bridge._approval_bridge(APPROVAL, None)
        requests = [args[2] for args, _ in self.http.call_args_list]
        self.assertEqual([(r.get_method(), r.host, r.selector) for r in requests], [
            ('POST', '127.0.0.1:4747', EVENTS), ('POST', '127.0.0.1:4747', '/api/permissions'),
            ('GET', '127.0.0.1:4747', '/api/permissions/test/wait?timeout=20'),
        ])
        self.assertEqual(json.loads(requests[1].data)['tool_input'], {'command': 'example'})

    def test_302_stops_approval(self):
        self.http.side_effect = [self.reply({}, 302, 'http://other.invalid/')]
        bridge._approval_bridge(APPROVAL, None)
        self.http.assert_called_once()


if __name__ == '__main__':
    unittest.main()
