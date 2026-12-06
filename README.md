# Dora

App per il restyle del dock di Windows: un dock a widget in vetro liquido, con pannelli che salgono dal widget, menu Start proprio, notifiche, badge e aggiornamenti automatici.

## Da dove viene

Dora nasce da [Lucent](https://github.com/Ayoub-Yone/Lucent) di Ayoub-Yone, rilasciato con licenza MIT. Il codice di partenza è Lucent 2.1.3; Dora riparte dalla versione 1.0.0. il README originale è in [`docs/LUCENT-README.md`](docs/LUCENT-README.md).

## Stato

- [x] Codice di Lucent importato come base
- [x] Aggiornamenti puntati alle Release di questo repository
- [x] Nuova chiave di firma per gli aggiornamenti
- [x] Rinomina completa nel codice (eseguibile, cartella dati, testi) con migrazione dei dati da Lucent
- [x] Controllo automatico: ogni modifica viene compilata su Windows
- [ ] Nuovo design system

## Passare da Lucent a Dora

Al primo avvio Dora copia da sola le impostazioni di Lucent (dock, widget, app fissate, sfondi del pulsante Start) da `%APPDATA%\lucent` a `%APPDATA%\dora`. L'installatore di Dora disinstalla Lucent se lo trova; la cartella dei dati di Lucent resta come copia di sicurezza.

## Sviluppo

Serve Windows con Node 22 e Rust stabile.

```
npm ci
npm run tauri dev
```

Per pubblicare una versione: crea un tag `vX.Y.Z` e caricalo. La GitHub Action `release` compila l'installatore, lo firma e crea la Release con il file per gli aggiornamenti.

## Licenza

MIT, vedi [LICENSE](LICENSE).
