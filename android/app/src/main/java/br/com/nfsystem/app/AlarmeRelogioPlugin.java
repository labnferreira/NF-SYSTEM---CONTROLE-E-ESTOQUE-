package br.com.nfsystem.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.AlarmClock;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AlarmeRelogio")
public class AlarmeRelogioPlugin extends Plugin {

    @PluginMethod
    public void criarAlarme(PluginCall call) {
        Integer hora = call.getInt("hora");
        Integer minuto = call.getInt("minuto");
        String mensagem = call.getString("mensagem", "Coleta Agendada - NFSystem");
        boolean pularConfirmacao = Boolean.TRUE.equals(call.getBoolean("pularConfirmacao", false));

        if (hora == null || minuto == null || hora < 0 || hora > 23 || minuto < 0 || minuto > 59) {
            call.reject("Parâmetros 'hora' (0-23) e 'minuto' (0-59) são obrigatórios.");
            return;
        }

        final int horaFinal = hora;
        final int minutoFinal = minuto;
        final String mensagemFinal = mensagem != null ? mensagem : "Coleta Agendada - NFSystem";

        getActivity().runOnUiThread(() -> {
            try {
                Intent intent = new Intent(AlarmClock.ACTION_SET_ALARM);
                intent.putExtra(AlarmClock.EXTRA_HOUR, horaFinal);
                intent.putExtra(AlarmClock.EXTRA_MINUTES, minutoFinal);
                intent.putExtra(AlarmClock.EXTRA_MESSAGE, mensagemFinal);
                intent.putExtra(AlarmClock.EXTRA_SKIP_UI, pularConfirmacao);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

                getActivity().startActivity(intent);

                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("hora", horaFinal);
                result.put("minuto", minutoFinal);
                result.put("mensagem", mensagemFinal);
                call.resolve(result);
            } catch (ActivityNotFoundException ex) {
                try {
                    Intent fallback = new Intent(AlarmClock.ACTION_SHOW_ALARMS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getActivity().startActivity(fallback);

                    JSObject result = new JSObject();
                    result.put("ok", true);
                    result.put("fallbackRelogio", true);
                    call.resolve(result);
                } catch (Exception fallbackErr) {
                    call.reject("Nenhum aplicativo de Relógio/Despertador encontrado neste aparelho.", fallbackErr);
                }
            } catch (Exception err) {
                call.reject("Não foi possível abrir o Relógio do celular: " + err.getMessage(), err);
            }
        });
    }

    @PluginMethod
    public void abrirRelogio(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                Intent intent = new Intent(AlarmClock.ACTION_SHOW_ALARMS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);

                JSObject result = new JSObject();
                result.put("ok", true);
                call.resolve(result);
            } catch (Exception err) {
                call.reject("Não foi possível abrir o Relógio do celular: " + err.getMessage(), err);
            }
        });
    }
}
