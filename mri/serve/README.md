# Lending the knee reader

One Mac that has the knee reader installed reads knee scans for servers that have not (D-046). The Docker image is
Node only, and the reader needs Python, PyTorch and 0.9 GB of weights (`mri/knee/README.md`).

It is still a research pre-read for the doctor to confirm, not a diagnosis (R3).

## How a scan travels

```
browser ──POST /api/mri/upload──▶ app server (MRI_REMOTE_URL, MRI_REMOTE_TOKEN)
                                      │  HTTPS, Authorization: Bearer <token>
                                      ▼
                         public address of the tunnel
                                      │
                                      ▼
            lending Mac: mri/serve/server.mjs on 127.0.0.1:8790
                                      │  token checked, then the same route as on any server
                                      ▼
                         mri/knee/read.py  ──▶  { acl: { score, band } }
```

- The browser talks only to the app server. It never sees the address or the token.
- The lending Mac serves `GET /api/mri/samples`, `POST /api/mri/read` and `POST /api/mri/upload`, and
  `GET /api/health` without a token. Everything else is 404.
- A sent-in scan is written to a temporary folder on the lending Mac and deleted when the answer is sent.

## On the Mac that lends

```sh
git clone <this repository> && cd body-explained
sh mri/serve/setup.sh
```

Safe to re-run. It needs node 20 or newer, uv, and Tailscale signed in. It does four things:

1. `mri/knee/setup.sh`: the venv, the weights, three demo knees.
2. Writes `MRI_READER_TOKEN` to this Mac's `.env` if there is none. It is never printed.
3. Installs a launchd agent, `dev.bodyexplained.mri-reader`, which keeps `mri/serve/server.mjs` running and the Mac
   awake. Log: `logs/mri-reader.log`.
4. `tailscale funnel --bg 8790`: the public HTTPS address. The first time, Tailscale prints a link to allow Funnel
   for this machine; open it once.

Stop lending: `tailscale funnel --https=443 off` takes the address away, and
`launchctl bootout gui/$(id -u)/dev.bodyexplained.mri-reader` stops the service.

Another tunnel works as well: `sh mri/serve/setup.sh --no-funnel`, then point it at `http://127.0.0.1:8790`.

## On the server that borrows

In its `.env`:

```
MRI_REMOTE_URL=https://<the address the lending Mac printed>
MRI_REMOTE_TOKEN=<the lending Mac's MRI_READER_TOKEN>
```

- Knee samples and sent-in knee scans then go to the lending Mac. Spine scans stay on the server:
  `MRI_REMOTE_READERS=knee,spine` sends both, and was not tried.
- If the lending Mac gives no answer, the server's own knee reader is used when it is installed. With none, the
  answer is 502 `reader_unreachable`.
- The check of which body part a sent-in scan shows (Gemini) runs on the borrowing server, after the answer comes
  back, so the lending Mac needs no partner key.
- Each machine keeps its own budget (CONTRACTS.md "AI pre-read of a scan"). On the lending Mac every caller arrives
  through the tunnel from the same address, so its budget is one for all callers: 30 uploads and 60 sample reads
  per ten minutes, two uploads at once.

## Check it

```sh
curl -s https://<address>/api/health                                         # {"ok":true,"mriReaders":true}
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<address>/api/mri/read -d '{}'   # 401 without the token
node --test server/test/mri_lend.test.mjs                                    # free, no model
```
