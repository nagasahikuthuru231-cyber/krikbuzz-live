
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '30s', target: 25 },
    { duration: '1m', target: 50 },
    { duration: '30s', target: 0 },
  ],
thresholds: {
  http_req_failed: ['rate<0.01'],
  http_req_duration: ['p(95)<1000'],
  checks: ['rate>0.99'],
},
};

export default function () {
  const response = http.get('http://127.0.0.1:4000/api/matches');

  check(response, {
    'status is 200': (r) => r.status === 200,
  });

  if (response.status !== 200) {
    console.log(`Failed request: status=${response.status}, body=${response.body}`);
  }

  sleep(1);
}
