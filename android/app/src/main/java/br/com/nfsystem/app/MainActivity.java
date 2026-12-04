package br.com.nfsystem.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AlarmeRelogioPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
