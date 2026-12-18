"""Return speech intervals in seconds for a normalized project video."""
import json, subprocess, sys
import numpy as np
import onnxruntime as ort

ort.disable_telemetry_events()
opts = ort.SessionOptions()
opts.intra_op_num_threads = 1
net = ort.InferenceSession('.deps/vad.onnx', opts, providers=['CPUExecutionProvider'])
pcm = subprocess.check_output(['ffmpeg','-nostdin','-v','error','-i',sys.argv[1],'-vn',
                               '-ac','1','-ar','16000','-f','s16le','pipe:1'],timeout=12)
if not pcm:
    raise ValueError('Missing audio')
samples = np.frombuffer(pcm,dtype='<i2').astype('float32')/32768
samples = np.pad(samples,(64,512))
state = np.zeros((2,1,128),np.float32)
segments = []
for k in range(0,len(samples)-576,512):
    score,state = net.run(None,{'input':samples[k:k+576][None,:],'state':state,
                                'sr':np.array(16000,dtype='int64')})
    if score.item() >= .5:
        if not segments or segments[-1][1] < k:
            segments.append([k,k+512])
        else:
            segments[-1][1] = k+512
print(json.dumps([[a/16000,b/16000] for a,b in segments if b-a >= 1536]))
