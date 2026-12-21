# 🌍 RouteReel

Crée des **vidéos animées de tes voyages** sur une carte satellite ou un globe 3D : un véhicule suit ton trajet, avec compteur de distance, musique et **export HD / Full HD / 4K sans filigrane**.

Inspiré des apps de type « MapAnim », mais gratuit, ouvert et sans abonnement.

## Fonctionnalités

- Étapes illimitées : recherche de villes (Nominatim), clic sur la carte, réordonner / supprimer
- 11 véhicules (avion, voiture, moto, camping-car, train, bateau, vélo, marche, hélico, fusée…), **un véhicule différent par trajet**
- Trajets en **grand cercle** (avion/bateau/train) ou **routes réelles** (OSRM : voiture, vélo, marche)
- Caméra cinématique (zoom avant/arrière automatique), suivi, ou vue d'ensemble
- Fonds : Satellite, Relief, Sombre, Clair + **globe 3D**
- Musique : 3 ambiances générées (libres de droits) ou **ton propre fichier audio**
- Formats 9:16, 16:9, 1:1, 4:5 — durée, taille du véhicule, couleur/épaisseur du trajet, km/miles
- **Import GPX** (waypoints, routes ou traces)
- Sauvegarde automatique + export/import de projet (`.routereel.json`)
- Export vidéo MP4 (ou WebM selon navigateur) avec le son

## Lancer

```bash
npm start        # sert le dossier sur http://localhost:5173
# ou : python -m http.server 5173
```

Aucune étape de build : HTML + ES modules + [MapLibre GL JS](https://maplibre.org). Utilise **Chrome / Edge** pour un export optimal.

## Export

L'export enregistre l'animation en temps réel (durée choisie) via `MediaRecorder`. L'option « Précharger la carte » parcourt d'abord le trajet pour charger les tuiles, ce qui donne une image plus nette. Garde l'onglet visible pendant l'export.

## Structure

```
index.html      interface
styles.css
src/app.js      état, carte, animation, export
src/geo.js      distances, grand cercle, routage, GPX, géocodage
src/audio.js    musique (fichier + synthé intégré)
```

## Idées pour la suite

- Surbrillance des pays traversés (GeoJSON)
- Photos aux étapes, drapeaux, modèles 3D (glTF)
- Export côté serveur (ffmpeg) pour du 4K parfaitement fluide
- Mode PWA / application mobile

## Données et licences

Fonds de carte © Esri / © OpenStreetMap, © CARTO — vérifie leurs conditions d'usage pour un usage commercial intensif. Code sous licence MIT.
