# Modèles 3D personnalisés (optionnel)

Dépose ici des fichiers `.glb` (glTF binaire) pour remplacer les modèles intégrés, puis décris-les dans `manifest.json` :

```json
{
  "plane":  { "file": "avion.glb" },
  "car":    { "file": "voiture.glb", "rotY": 180 }
}
```

- Identifiants : `plane car moto camper bus train ship bike walk heli rocket`
- `rotY` (degrés, défaut 180) : orientation. Un modèle glTF standard regarde vers +Z ; l'app attend le nord (-Z).
- Les véhicules sans entrée gardent le modèle intégré.
- Vérifie la licence de chaque modèle (CC0 / CC-BY…) et cite l'auteur si elle l'exige.
