#pragma once
#include "AssetData.h"
#include "ModelMesh.h"

namespace CyberSkate
{
class Asset
{
  public:
    Asset();
    void Load();
    void Unload();
    bool IsLoaded() const;
    void SetData(const AssetData& assetData);
    const AssetData& GetData() const;
    const ModelMesh& GetModel() const;

  private:
    AssetData data;
    ModelMesh model;
    bool loaded;
};
} // namespace CyberSkate
