package vn.caro.omni;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

@CapacitorPlugin(name = "CaroSecureStorage")
public class CaroSecureStorage extends Plugin {
    private static final String ALIAS = "caro.session.v1";
    private SharedPreferences store() {
        return getContext().getSharedPreferences(ALIAS, Context.MODE_PRIVATE);
    }
    private synchronized SecretKey secret() throws Exception {
        KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
        keys.load(null);
        SecretKey key = (SecretKey) keys.getKey(ALIAS, null);
        if (key != null) return key;
        KeyGenerator generator = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
    private String key(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.isEmpty() || key.length() > 512) throw new IllegalArgumentException("Invalid session key");
        return key;
    }
    @PluginMethod
    public void get(PluginCall call) {
        try {
            String key = key(call);
            String saved = store().getString(key, null);
            JSObject out = new JSObject();
            if (saved == null) out.put("value", JSONObject.NULL);
            else {
                String[] parts = saved.split("\\.", 2);
                if (parts.length != 2) throw new GeneralSecurityException("Invalid record");
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
                cipher.updateAAD(key.getBytes(StandardCharsets.UTF_8));
                out.put("value", new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8));
            }
            call.resolve(out);
        } catch (Exception error) { call.reject("Could not read the mobile session", error); }
    }
    @PluginMethod
    public void set(PluginCall call) {
        try {
            String key = key(call);
            String value = call.getString("value");
            if (value == null || value.length() > 1024) throw new IllegalArgumentException("Invalid session");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, secret());
            cipher.updateAAD(key.getBytes(StandardCharsets.UTF_8));
            String saved = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + "." +
                Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!store().edit().putString(key, saved).commit()) throw new IllegalStateException("Write failed");
            call.resolve();
        } catch (Exception error) { call.reject("Could not save the mobile session", error); }
    }
    @PluginMethod
    public void remove(PluginCall call) {
        try {
            if (!store().edit().remove(key(call)).commit()) throw new IllegalStateException("Write failed");
            call.resolve();
        } catch (Exception error) { call.reject("Could not clear the mobile session", error); }
    }
}
