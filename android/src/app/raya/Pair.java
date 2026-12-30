package app.raya;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/** Receives the addresses from tools/phone_app.py. Only adb can start it (see the manifest). */
public class Pair extends Activity {
    static String once;                                  // the pairing key: used once, never written down

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent i = getIntent();
        String home = i.getStringExtra("home"), mac = i.getStringExtra("mac");
        var e = Main.prefs(this).edit();
        if (Main.address(home)) { e.putString("home", home); once = i.getStringExtra("key"); }
        if (mac != null && mac.isEmpty()) e.remove("mac");
        else if (Main.address(mac)) e.putString("mac", mac);
        e.commit();
        startActivity(new Intent(this, Main.class).putExtra("changed", true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        finish();
    }
}
