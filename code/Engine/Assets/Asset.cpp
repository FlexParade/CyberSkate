#include "Asset.h"
#include "ModelLoader.h"
#include "TextureLoader.h"

namespace CyberSkate
{
Asset::Asset()
{
    loaded = false;
    data.type = AssetType::Model;
    data.loaded = false;
}

void Asset::Load()
{
    bool ok = false;
    model = ModelMesh();
    if (data.path.empty())
    {
        loaded = false;
        data.loaded = false;
        return;
    }
    if (data.type == AssetType::Model)
    {
        ModelLoader models;
        ok = models.LoadModel(data.path);
        if (ok)
            model = models.GetModel();
    }
    else if (data.type == AssetType::Texture)
    {
        TextureLoader textures;
        ok = textures.LoadTexture(data.path);
    }
    else
    {
        ok = true;
    }
    loaded = ok;
    data.loaded = ok;
}

void Asset::Unload()
{
    loaded = false;
    data.loaded = false;
    model = ModelMesh();
}

bool Asset::IsLoaded() const
{
    return loaded;
}

void Asset::SetData(const AssetData& assetData)
{
    data = assetData;
}

const AssetData& Asset::GetData() const
{
    return data;
}

const ModelMesh& Asset::GetModel() const
{
    return model;
}
} // namespace CyberSkate
