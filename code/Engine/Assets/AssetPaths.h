#pragma once
// Asset path resolution shared by ModelLoader / TextureLoader / audio hooks.
//
// Game code refers to assets with the legacy "Assets/..." prefix (e.g.
// "Assets/characters/chrom.glb"). The studio keeps them in pod folders:
//   <root>/models/...          GLB meshes (Pod 3)
//   <root>/assets/...          textures, UI, audio (Pod 2)
//   <root>/rigging-motion/...  skeletons and clips (Pod 4)
// <root> is $CYBERSKATE_ASSET_ROOT, else the CMake CYBERSKATE_ASSET_ROOT define,
// else "..", else ".". The first existing candidate wins; the input path is
// returned unchanged when nothing exists so loaders fail with the original name.
#include <cstdlib>
#include <filesystem>
#include <string>
#include <vector>

namespace CyberSkate
{
inline std::vector<std::string> AssetRoots()
{
    std::vector<std::string> roots;
    if (const char* env = std::getenv("CYBERSKATE_ASSET_ROOT"))
        roots.emplace_back(env);
#ifdef CYBERSKATE_ASSET_ROOT
    roots.emplace_back(CYBERSKATE_ASSET_ROOT);
#endif
    roots.emplace_back("..");
    roots.emplace_back(".");
    return roots;
}

inline std::string ResolveAssetPath(const std::string& path)
{
    namespace fs = std::filesystem;
    std::error_code ec;
    if (path.empty() || fs::exists(path, ec))
        return path;
    std::string rest = path;
    for (const char* prefix : {"Assets/", "assets/", "./Assets/"})
    {
        std::string p(prefix);
        if (rest.rfind(p, 0) == 0)
        {
            rest = rest.substr(p.size());
            break;
        }
    }
    const bool mesh = rest.size() > 4 &&
                      (rest.compare(rest.size() - 4, 4, ".glb") == 0 || rest.compare(rest.size() - 5, 5, ".gltf") == 0);
    for (const std::string& root : AssetRoots())
    {
        std::vector<fs::path> candidates;
        if (mesh)
            candidates.push_back(fs::path(root) / "models" / rest);
        candidates.push_back(fs::path(root) / "assets" / rest);
        candidates.push_back(fs::path(root) / "rigging-motion" / rest);
        candidates.push_back(fs::path(root) / rest);
        for (const fs::path& c : candidates)
            if (fs::exists(c, ec))
                return c.string();
    }
    return path;
}
} // namespace CyberSkate
