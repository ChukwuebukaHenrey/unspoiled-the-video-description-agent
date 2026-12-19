"""GPU runner. Expects the notebook's probe functions and embedded frames."""
import hashlib, os, shutil, subprocess, tempfile, threading, socket, platform
from contextlib import contextmanager

RUNTIME = 'https://github.com/ggml-org/llama.cpp/releases/download/b13435/'
ARCHIVES = [
    ('llama-b13435-bin-ubuntu-cuda-12.8-x64.tar.gz','1d675766960981da835b23a5ef0031a2d86992b3782572a0123f34157f18ac52'),
    ('cudart-llama-b13435-bin-ubuntu-cuda-12.8-x64.tar.gz','9c1068ed3402dffdea1e91656ca65b4f4d7be9360702275b5cba1a6337479eea'),
]
MODELS = {
    '4B': ('Qwen/Qwen3-VL-4B-Instruct-GGUF','1cd86afb9a95c410a6038ab3b40d8b578c892266',
           ('Qwen3VL-4B-Instruct-Q4_K_M.gguf','66358cb18bb6b3b1b6675aa412c7a88ef01d228f481184d13668e5201c730a0a'),
           ('mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf','30ba2c7dd3127a4561b6cba9d13d0f711c91bdb38742e2f56d73c8cb596bd06d')),
    '9B': ('unsloth/Qwen3.5-9B-GGUF','3885219b6810b007914f3a7950a8d1b469d598a5',
           ('Qwen3.5-9B-Q4_K_M.gguf','03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8'),
           ('mmproj-F16.gguf','f70dc3509053962b0d0d3ee8a7eacebf5d60aa560cad78254ae8698516ae029f')),
}

def fetch(url, target, digest):
    print('Downloading',target.name,flush=True)
    command=['curl','-fsSL','--proto','=https','--proto-redir','=https','--retry','3',
        '--connect-timeout','25','--max-time','1800','-o',str(target)]
    try:
        subprocess.run([*command,url],check=True)
    except subprocess.CalledProcessError as exc:
        if not url.startswith('https://huggingface.co/') or exc.returncode not in (18,22,28,52,56):
            raise
        print('Retrying the same pinned file using the direct download link',flush=True)
        subprocess.run([*command,url+'?download=true'],check=True)
    h=hashlib.sha256()
    with target.open('rb') as f:
        for block in iter(lambda:f.read(4*1024*1024),b''):
            h.update(block)
    if h.hexdigest()!=digest:
        raise ValueError('Checksum failed for '+target.name)
    return target

def device(fields):
    # Some notebook images expose the NVIDIA driver without the CLI utility.
    smi = shutil.which('nvidia-smi')
    if smi:
        try:
            return subprocess.check_output([smi,'-i','0','--query-gpu='+fields,
                '--format=csv,noheader,nounits'],text=True,timeout=10,stderr=subprocess.DEVNULL).strip()
        except (OSError,subprocess.SubprocessError):
            pass
    try:
        import torch
    except ImportError as error:
        raise RuntimeError('No working nvidia-smi or PyTorch to verify the GPU') from error
    if not torch.cuda.is_available():
        print('GPU probe: nvidia-smi usable=False, torch CUDA build=', torch.version.cuda,
              'visible devices=', torch.cuda.device_count(), 'device node=',os.path.exists('/dev/nvidia0'),flush=True)
        raise RuntimeError('The session exposes no usable CUDA device. No model downloads started.')
    free,total = torch.cuda.mem_get_info(0)
    if fields=='memory.used':
        return str((total-free)//2**20)
    return f'{torch.cuda.get_device_name(0)}, {total//2**20}, torch CUDA {torch.version.cuda}'

@contextmanager
def serve_model(which, directory, server, env, result, save):
    repo,rev,*files=MODELS[which]
    result.update(repo=repo,revision=rev)
    start=time.monotonic()
    weights=[fetch(f'https://huggingface.co/{repo}/resolve/{rev}/{name}',directory/name,digest)
             for name,digest in files]
    result['download_and_check_seconds']=round(time.monotonic()-start,2)
    before=int(device('memory.used'))
    samples=[before]
    done=threading.Event()
    def monitor():
        while not done.wait(.4):
            try: samples.append(int(device('memory.used')))
            except Exception: break
    worker=threading.Thread(target=monitor,daemon=True)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    log=directory/'server.log'
    command=[str(server),'-m',str(weights[0]),'--mmproj',str(weights[1]),'--host','127.0.0.1',
             '--port',str(port),'-ngl','99','-c','4096','-np','1','-t','4','--reasoning','off',
             '--no-cache-prompt','--image-min-tokens','48','--image-max-tokens','96']
    start=time.monotonic()
    with log.open('w') as out:
        proc=subprocess.Popen(command,env=env,stdout=out,stderr=out)
        worker.start()
        try:
            opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
            while time.monotonic()-start<240:
                if proc.poll() is not None: raise RuntimeError('Server exited while loading')
                try:
                    with opener.open(f'http://127.0.0.1:{port}/health',timeout=2) as resp:
                        if json.load(resp).get('status')=='ok': break
                except OSError: pass
                time.sleep(.5)
            else: raise TimeoutError('Load exceeded four minutes')
            result['startup_seconds']=round(time.monotonic()-start,3)
            active=int(device('memory.used'))
            samples.append(active)
            result['loaded_gpu_MiB']=active
            if active-before < 1024: raise RuntimeError('GPU offload unconfirmed. Check server log.')
            print('Ready',which,active,'MiB on device',flush=True)
            yield port
        except Exception:
            result['log_tail']=log.read_text(errors='replace')[-1800:]
            print(result['log_tail'])
            raise
        finally:
            done.set()
            proc.terminate()
            try: proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            worker.join(timeout=12)
            result.update(initial_gpu_MiB=before,peak_device_MiB=max(samples),gpu_samples=len(samples))
            save()

def benchmark(models, repeats, hybrid=False):
    assert models and all(key in MODELS for key in models) and 1<=repeats<=5
    gpu=device('name,memory.total,driver_version')
    print('GPU 0, MiB, driver:',gpu)
    space=14 if hybrid else 10
    if shutil.disk_usage('/tmp').free<space*1024**3:
        raise RuntimeError(f'Need {space} GiB free temporary disk space')
    result={'gpu':gpu,'platform':platform.platform(),'runtime':'llama.cpp b13435, CUDA 12.8',
            'repeats':repeats,'results':{}}
    report=Path.cwd()/'unspoiled-results.json'
    def save():
        tmp=report.with_suffix('.tmp')
        tmp.write_text(json.dumps(result,indent=2))
        tmp.replace(report)
    save()
    with tempfile.TemporaryDirectory(prefix='unspoiled-') as d:
        path=Path(d)
        for name,digest in ARCHIVES:
            archive=fetch(RUNTIME+name,path/name,digest)
            subprocess.run(['tar','-xzf',str(archive),'-C',d],check=True)
            archive.unlink()
        server=next(path.rglob('llama-server'))
        libs=sorted({str(f.parent) for f in path.rglob('*.so*')})
        env=dict(os.environ,CUDA_VISIBLE_DEVICES='0',LD_LIBRARY_PATH=':'.join(libs+[os.getenv('LD_LIBRARY_PATH','')]))
        check=subprocess.run([str(server),'--list-devices'],env=env,text=True,capture_output=True)
        info=check.stdout+check.stderr
        print(info[-1100:])
        if check.returncode or 'CUDA0' not in info:
            raise RuntimeError('CUDA runtime incompatible. Try T4. No CPU results counted as GPU.')
        if hybrid:
            if models!=['4B','9B'] or repeats!=1:
                raise ValueError('Hybrid review needs a single pass with both models')
            primary,secondary={},{}
            result['results']={'4B':primary,'9B':secondary}
            with tempfile.TemporaryDirectory(dir=d) as a, tempfile.TemporaryDirectory(dir=d) as b:
                with serve_model('4B',Path(a),server,env,primary,save) as first, \
                     serve_model('9B',Path(b),server,env,secondary,save) as second:
                    probe(DATA,first,primary,save,secondary=(second,secondary))
            print('Combined sampled peak device memory in MiB',primary['peak_device_MiB'])
            return result
        for key in models:
            row=result['results'][key]={}
            try:
                with tempfile.TemporaryDirectory(dir=d) as temp, \
                     serve_model(key,Path(temp),server,env,row,save) as port:
                    probe(DATA,port,row,save,repeats)
                print(key,'sampled peak device memory in MiB',row['peak_device_MiB'])
            except Exception as exc:
                row['error']=str(exc)
                print(key,'failed:',exc)
            save()
    print('Report:',report)
    return result
