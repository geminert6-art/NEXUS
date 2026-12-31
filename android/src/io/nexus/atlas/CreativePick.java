package io.nexus.atlas;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.Locale;
import java.util.UUID;
import org.json.JSONObject;

/** Transient, seekable, read-only document selected specifically for a project.
 * No persistent URI grants, media copies, indexing or access to siblings. */
final class CreativePick {
    private static final long LIMIT=1L<<30;
    private final Activity activity;
    private ParcelFileDescriptor.AutoCloseInputStream stream;
    private FileChannel channel;
    private Uri uri;
    private String token;
    private long size;
    CreativePick(Activity activity){this.activity=activity;}
    synchronized JSONObject begin(Uri selected) throws Exception {
        close();
        if(!"content".equals(selected.getScheme()))throw new IOException("Choose a project from Files.");
        String name=null;
        try(Cursor c=activity.getContentResolver().query(selected,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(c!=null&&c.moveToFirst())name=c.getString(0);
        }
        if(name==null||!name.toLowerCase(Locale.ROOT).endsWith(".g6project"))throw new IOException("Choose a .g6project file.");
        ParcelFileDescriptor fd=activity.getContentResolver().openFileDescriptor(selected,"r");
        if(fd==null)throw new IOException("Selected file is unavailable.");
        try{
            size=fd.getStatSize();
            if(size<22||size>LIMIT)throw new IOException("Choose a seekable project no larger than 1 GiB. Save a local copy if the provider cannot report its size.");
            stream=new ParcelFileDescriptor.AutoCloseInputStream(fd);
            channel=stream.getChannel();channel.position(0);
            token=UUID.randomUUID().toString();uri=selected;
            return new JSONObject().put("token",token).put("size",size);
        }catch(Exception e){if(stream==null)fd.close();close();throw e;}
    }
    private void require(String t)throws IOException{
        if(channel==null||!t.equals(token))throw new IOException("Select the project again.");
    }
    synchronized String range(String t,long offset,int count)throws Exception{
        require(t);
        if(offset<0||count<0||count>(1<<20)||offset>size-count||channel.size()!=size)throw new IOException("Selected project changed or metadata range is invalid.");
        ByteBuffer b=ByteBuffer.allocate(count);channel.position(offset);
        while(b.hasRemaining()){if(channel.read(b)<=0)throw new IOException("Selected project is unavailable.");}
        return Base64.encodeToString(b.array(),Base64.NO_WRAP);
    }
    synchronized Intent handoff(String t)throws Exception{
        require(t);
        Intent i=new Intent(Intent.ACTION_SEND).setType("application/octet-stream")
            .putExtra(Intent.EXTRA_STREAM,uri);
        i.setClipData(ClipData.newRawUri("Selected creative project",uri));
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return Intent.createChooser(i,"Share the selected project file").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }
    synchronized void end(String t){if(t.equals(token))close();}
    synchronized void close(){
        if(stream!=null){try{stream.close();}catch(IOException ignored){}}
        stream=null;channel=null;uri=null;token=null;size=0;
    }
}
