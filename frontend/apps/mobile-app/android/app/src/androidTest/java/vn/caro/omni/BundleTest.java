package vn.caro.omni;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.Arrays;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class BundleTest {
    @Test
    public void installsBoardAndOfflineWorker() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("vn.caro.omni", app.getPackageName());
        assertTrue(Arrays.asList(app.getAssets().list("public")).contains("index.html"));
        assertTrue(Arrays.stream(app.getAssets().list("public/assets"))
            .anyMatch(name -> name.startsWith("caro-ai.worker-") && name.endsWith(".js")));
    }
}
