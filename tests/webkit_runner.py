import ctypes as c,os,sys,time
os.environ.setdefault('WEBKIT_DISABLE_COMPOSITING_MODE','1')
g=c.CDLL('libgtk-3.so.0')
w=c.CDLL('libwebkit2gtk-4.1.so.0')
ptr=c.c_void_p
def bind(lib,name,out,*args):
 f=getattr(lib,name);f.argtypes=args;f.restype=out;return f
bind(g,'gtk_init',None,ptr,ptr)(None,None)
win=bind(g,'gtk_window_new',ptr,c.c_int)(0)
view=bind(w,'webkit_web_view_new',ptr)()
bind(g,'gtk_container_add',None,ptr,ptr)(win,view)
bind(g,'gtk_window_set_default_size',None,ptr,c.c_int,c.c_int)(win,1100,920)
bind(g,'gtk_widget_show_all',None,ptr)(win)
title=bind(w,'webkit_web_view_get_title',c.c_char_p,ptr)
iterate=bind(g,'gtk_main_iteration_do',c.c_int,c.c_int)
load=bind(w,'webkit_web_view_load_uri',None,ptr,c.c_char_p)
html=bind(w,'webkit_web_view_load_html',None,ptr,c.c_char_p,c.c_char_p)
def start(address):
 assert address.startswith("http://127.0.0.1:")
 load(view,address.encode())
 end=time.monotonic()+110
 while time.monotonic()<end:
  iterate(0)
  t=title(view) or b''
  if t.startswith(b'ERROR') or t==b'suite finished':
   print(t,flush=True);return
  time.sleep(.001)
 print('timeout',title(view))
