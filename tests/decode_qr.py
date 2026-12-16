"""Decode the fixture QR drawn by the staging encoder. Requires libzbar and Pillow."""
import sys,ctypes as c
from PIL import Image
z=c.CDLL('libzbar.so.0')
def bind(n,out,*args):
 f=getattr(z,'zbar_'+n);f.argtypes=args;f.restype=out;return f
p=c.c_void_p;i=c.c_uint
scan=bind('image_scanner_create',p)()
img=bind('image_create',p)()
pic=Image.open(sys.argv[1]).convert('L')
buf=c.create_string_buffer(pic.tobytes())
bind('image_set_format',None,p,c.c_ulong)(img,int.from_bytes(b'Y800','little'))
bind('image_set_size',None,p,i,i)(img,*pic.size)
bind('image_set_data',None,p,p,c.c_ulong,p)(img,buf,len(buf)-1,None)
assert bind('scan_image',c.c_int,p,p)(scan,img)==1
s=bind('image_first_symbol',p,p)(img)
url=bind('symbol_get_data',c.c_char_p,p)(s).decode()
assert url=='https://beyondthedates.github.io/beyond-the-dates-staging/operations-qr-test.html?s=22222222-2222-4222-a222-222222222222'
print('PASS staging QR round trip')
