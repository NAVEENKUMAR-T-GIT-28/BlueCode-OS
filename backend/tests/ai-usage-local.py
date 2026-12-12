"""Disposable loopback only. Requires PostgreSQL CLI, POSTGREST_BIN and Node."""
import base64, hashlib, hmac, json, os, secrets, socket, subprocess, sys, tempfile, time
from pathlib import Path

root = Path(__file__).resolve().parents[1]
def port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return str(sock.getsockname()[1])

def encode(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=')

def main():
    secret = secrets.token_hex(32)
    payload = encode(b'{"alg":"HS256","typ":"JWT"}') + b'.' + encode(json.dumps(
        {'role':'service_role','exp':int(time.time())+600}).encode())
    token = payload + b'.' + encode(hmac.new(secret.encode(),payload,hashlib.sha256).digest())
    password = secrets.token_hex(24)
    env = {k:v for k,v in os.environ.items() if not k.startswith(('PG','PGRST_','SUPABASE_'))}
    env['PGPASSWORD'] = password
    pg = port()
    with tempfile.TemporaryDirectory(prefix='bluecode-ai01c-') as tmp:
        data = Path(tmp)/'pg'
        pw = Path(tmp)/'pw'
        pw.write_text(password)
        def run(*args,sql=None):
            subprocess.run(args,check=True,env=env,input=sql,encoding='utf8',stdout=subprocess.DEVNULL)
        run('initdb','-D',data,'-U','fixture_owner','--auth=scram-sha-256','--no-locale','-E','UTF8','--pwfile',pw)
        run('pg_ctl','-D',data,'-l',Path(tmp)/'pg.log','-o',f'-h 127.0.0.1 -p {pg}','-w','start')
        try:
            schema = (root/'supabase/01_schema.sql').read_text(encoding='utf8')
            upgrade = (root/'sql-upgrades/20261211_ai_engine.sql').read_text(encoding='utf8')
            assert upgrade.rstrip() in schema
            schema = '\n'.join(line for line in schema.splitlines() if not line.startswith(
                ('create extension if not exists pg_cron;', 'select cron.schedule(')))
            def sql(text):
                run('psql','-X','-q','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',pg,
                    '-U','fixture_owner','-d','postgres',sql='set client_min_messages=warning;\n'+text)
            sql('create role anon; create role authenticated; create role service_role bypassrls;')
            sql(schema)
            sql((root/'supabase/02_seed.sql').read_text(encoding='utf8'))
            sql((root/'tests/founder-ai-foundation.sql').read_text(encoding='utf8'))
            sql('begin;\n'+upgrade[upgrade.index('-- AI-01C begin'):upgrade.index('-- AI-01C end')]+'commit;')
            print('Fresh schema, AI-01A SQL fixture and v12 function replacement passed (pg_cron excluded)',flush=True)
            rest = port()
            url = 'http://127.0.0.1:'+rest
            settings = dict(env,PGRST_DB_URI=f'postgresql://fixture_owner:{password}@127.0.0.1:{pg}/postgres',
                PGRST_SERVER_HOST='127.0.0.1',PGRST_SERVER_PORT=rest,PGRST_DB_SCHEMAS='public',
                PGRST_JWT_SECRET=secret,PGRST_DB_ANON_ROLE='anon',PGRST_LOG_LEVEL='error')
            server = subprocess.Popen([env.get('POSTGREST_BIN','postgrest')],env=settings)
            try:
                for _ in range(100):
                    if server.poll() is not None: raise RuntimeError('PostgREST stopped')
                    try:
                        with socket.create_connection(('127.0.0.1',int(rest)),timeout=.2): break
                    except OSError: time.sleep(.1)
                else: raise RuntimeError('PostgREST unavailable')
                subprocess.run(['node','--test',str(root/'tests/ai-usage.integration.js')],check=True,
                    env=dict(env,NODE_ENV='test',AI_TEST_URL=url,AI_TEST_TOKEN=token.decode(),
                             AI_TEST_LIVE=str(int('--live' in sys.argv))))
            finally:
                server.terminate()
                server.wait()
        finally:
            run('pg_ctl','-D',data,'-m','fast','-w','stop')

if __name__=='__main__': main()
