#!/bin/sh
set -eu
FFMPEG=${FFMPEG:-ffmpeg}
FONT=${FONT:-/System/Library/Fonts/Supplemental/Arial.ttf}
for spec in 'wide 1280 720' 'fourthree 960 720'; do
  set -- $spec
  "$FFMPEG" -hide_banner -loglevel error -y -f lavfi -i "color=c=0x162739:s=${2}x${3}:r=25:d=10" -f lavfi -i "aevalsrc=if(lt(mod(t\,1)\,0.06)\,0.3*sin(2*PI*880*t)\,0):s=48000:d=10" -vf "drawbox=x=0:y=0:w=iw:h=ih:color=white:t=8,drawbox=x=40:y=40:w=100:h=100:color=red:t=fill,drawbox=x=iw-140:y=40:w=100:h=100:color=yellow:t=fill,drawbox=x=40:y=ih-140:w=100:h=100:color=cyan:t=fill,drawbox=x=iw-140:y=ih-140:w=100:h=100:color=lime:t=fill,drawtext=fontfile='$FONT':text='TL':x=45:y=55:fontsize=45:fontcolor=black,drawtext=fontfile='$FONT':text='TR':x=w-135:y=55:fontsize=45:fontcolor=black,drawtext=fontfile='$FONT':text='BL':x=45:y=h-125:fontsize=45:fontcolor=black,drawtext=fontfile='$FONT':text='BR':x=w-135:y=h-125:fontsize=45:fontcolor=black,drawtext=fontfile='$FONT':text='%{pts\\:hms}':x=(w-text_w)/2:y=h/2:fontsize=64:fontcolor=white,drawbox=x=(iw-200)/2:y=ih/2+100:w=200:h=200:color=white:t=4" -c:v libx264 -profile:v high -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart -shortest "app/assets/$1.mp4"
done
