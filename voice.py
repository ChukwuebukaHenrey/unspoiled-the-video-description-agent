import espeakng_loader as es, ctypes as c, sys, wave, pathlib
lib=es.load_library()
rate=lib.espeak_Initialize(2,0,str(pathlib.Path(es.get_data_path()).parent).encode(),0)
assert rate>0 and lib.espeak_SetVoiceByName(b'en-us')==0
lib.espeak_SetParameter(1,165,0)
data=[]
@c.CFUNCTYPE(c.c_int,c.c_void_p,c.c_int,c.c_void_p)
def receive(ptr,n,events):
    if ptr and n: data.append(c.string_at(ptr,2*n))
    return 0
lib.espeak_SetSynthCallback(receive)
msg=sys.argv[2].encode() + b'\n'+b'\0'
assert lib.espeak_Synth(msg,len(msg),0,1,0,1,None,None)==0
audio=b''.join(data)
assert len(audio)>0
if len(sys.argv)>1:
    with wave.open(sys.argv[1],'wb') as w:
        w.setparams((1,2,rate,0,'NONE',''))
        w.writeframes(audio)
print(round(len(audio)/2/rate,3))
