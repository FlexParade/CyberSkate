#include "ResourceManager.h"

namespace CyberSkate
{
ResourceManager::ResourceManager() {}

void ResourceManager::LoadAsset(Asset asset)
{
    asset.Load();
    assets.push_back(asset);
}

void ResourceManager::UnloadAll()
{
    for (auto& asset : assets)
    {
        asset.Unload();
    }
    assets.clear();
}

void ResourceManager::Update() {}

Asset* ResourceManager::Find(const std::string& id)
{
    for (auto& asset : assets)
    {
        if (asset.GetData().id == id)
            return &asset;
    }
    return nullptr;
}
} // namespace CyberSkate
