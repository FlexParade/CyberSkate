#include "ModelLoader.h"
#include "AssetPaths.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <fstream>
#include <utility>

namespace CyberSkate
{
namespace
{
struct Json
{
    enum Type
    {
        Null,
        Bool,
        Number,
        String,
        Array,
        Object
    };

    Type type = Null;
    bool boolean = false;
    double number = 0.0;
    std::string text;
    std::vector<Json> array;
    std::vector<std::pair<std::string, Json>> fields;

    const Json* field(const char* key) const
    {
        if (type != Object)
            return nullptr;
        for (const auto& item : fields)
        {
            if (item.first == key)
                return &item.second;
        }
        return nullptr;
    }

    int asInt(int fallback) const
    {
        if (type != Number)
            return fallback;
        return static_cast<int>(number);
    }
};

class JsonReader
{
  public:
    explicit JsonReader(const std::string& source) : text(source), index(0) {}

    bool parse(Json& out)
    {
        skip();
        if (!value(out))
            return false;
        skip();
        return true;
    }

  private:
    void skip()
    {
        while (index < text.size())
        {
            char c = text[index];
            if (c != ' ' && c != '\n' && c != '\r' && c != '\t')
                break;
            index++;
        }
    }

    bool value(Json& out)
    {
        skip();
        if (index >= text.size())
            return false;
        char c = text[index];
        if (c == '{')
            return object(out);
        if (c == '[')
            return array(out);
        if (c == '"')
            return string(out);
        if (c == 't' || c == 'f')
            return boolean(out);
        if (c == 'n')
            return null(out);
        return number(out);
    }

    bool object(Json& out)
    {
        index++;
        out.type = Json::Object;
        skip();
        if (index < text.size() && text[index] == '}')
        {
            index++;
            return true;
        }
        while (index < text.size())
        {
            Json key;
            if (!string(key))
                return false;
            skip();
            if (index >= text.size() || text[index] != ':')
                return false;
            index++;
            Json child;
            if (!value(child))
                return false;
            out.fields.emplace_back(key.text, std::move(child));
            skip();
            if (index >= text.size())
                return false;
            if (text[index] == ',')
            {
                index++;
                continue;
            }
            if (text[index] == '}')
            {
                index++;
                return true;
            }
            return false;
        }
        return false;
    }

    bool array(Json& out)
    {
        index++;
        out.type = Json::Array;
        skip();
        if (index < text.size() && text[index] == ']')
        {
            index++;
            return true;
        }
        while (index < text.size())
        {
            Json child;
            if (!value(child))
                return false;
            out.array.push_back(std::move(child));
            skip();
            if (index >= text.size())
                return false;
            if (text[index] == ',')
            {
                index++;
                continue;
            }
            if (text[index] == ']')
            {
                index++;
                return true;
            }
            return false;
        }
        return false;
    }

    bool string(Json& out)
    {
        if (index >= text.size() || text[index] != '"')
            return false;
        index++;
        out.type = Json::String;
        out.text.clear();
        while (index < text.size())
        {
            char c = text[index++];
            if (c == '"')
                return true;
            if (c != '\\')
            {
                out.text.push_back(c);
                continue;
            }
            if (index >= text.size())
                return false;
            char escaped = text[index++];
            if (escaped == '"' || escaped == '\\' || escaped == '/')
                out.text.push_back(escaped);
            else if (escaped == 'b')
                out.text.push_back('\b');
            else if (escaped == 'f')
                out.text.push_back('\f');
            else if (escaped == 'n')
                out.text.push_back('\n');
            else if (escaped == 'r')
                out.text.push_back('\r');
            else if (escaped == 't')
                out.text.push_back('\t');
            else if (escaped == 'u')
            {
                if (index + 4 > text.size())
                    return false;
                index += 4;
                out.text.push_back('?');
            }
            else
            {
                return false;
            }
        }
        return false;
    }

    bool boolean(Json& out)
    {
        if (text.compare(index, 4, "true") == 0)
        {
            index += 4;
            out.type = Json::Bool;
            out.boolean = true;
            return true;
        }
        if (text.compare(index, 5, "false") == 0)
        {
            index += 5;
            out.type = Json::Bool;
            out.boolean = false;
            return true;
        }
        return false;
    }

    bool null(Json& out)
    {
        if (text.compare(index, 4, "null") != 0)
            return false;
        index += 4;
        out.type = Json::Null;
        return true;
    }

    bool number(Json& out)
    {
        size_t start = index;
        if (index < text.size() && (text[index] == '-' || text[index] == '+'))
            index++;
        while (index < text.size())
        {
            char c = text[index];
            if ((c < '0' || c > '9') && c != '.' && c != 'e' && c != 'E' && c != '+' && c != '-')
                break;
            index++;
        }
        if (start == index)
            return false;
        try
        {
            out.number = std::stod(text.substr(start, index - start));
        }
        catch (...)
        {
            return false;
        }
        out.type = Json::Number;
        return true;
    }

    const std::string& text;
    size_t index;
};

int jsonInt(const Json& object, const char* key, int fallback)
{
    const Json* value = object.field(key);
    if (value == nullptr)
        return fallback;
    return value->asInt(fallback);
}

bool jsonVec(const Json* value, float* out, int count)
{
    if (value == nullptr || value->type != Json::Array || (int)value->array.size() < count)
        return false;
    for (int i = 0; i < count; i++)
    {
        if (value->array[i].type != Json::Number)
            return false;
        out[i] = static_cast<float>(value->array[i].number);
    }
    return true;
}

void multiply(const float a[16], const float b[16], float out[16])
{
    float result[16];
    for (int column = 0; column < 4; column++)
    {
        for (int row = 0; row < 4; row++)
        {
            result[column * 4 + row] = a[row] * b[column * 4] + a[4 + row] * b[column * 4 + 1] +
                                       a[8 + row] * b[column * 4 + 2] + a[12 + row] * b[column * 4 + 3];
        }
    }
    std::memcpy(out, result, sizeof(result));
}

void fromTrs(const float translation[3], const float rotation[4], const float scale[3], float m[16])
{
    float x = rotation[0];
    float y = rotation[1];
    float z = rotation[2];
    float w = rotation[3];
    float xx = x * x;
    float yy = y * y;
    float zz = z * z;
    float xy = x * y;
    float xz = x * z;
    float yz = y * z;
    float wx = w * x;
    float wy = w * y;
    float wz = w * z;
    m[0] = (1.0f - 2.0f * (yy + zz)) * scale[0];
    m[1] = (2.0f * (xy + wz)) * scale[0];
    m[2] = (2.0f * (xz - wy)) * scale[0];
    m[3] = 0.0f;
    m[4] = (2.0f * (xy - wz)) * scale[1];
    m[5] = (1.0f - 2.0f * (xx + zz)) * scale[1];
    m[6] = (2.0f * (yz + wx)) * scale[1];
    m[7] = 0.0f;
    m[8] = (2.0f * (xz + wy)) * scale[2];
    m[9] = (2.0f * (yz - wx)) * scale[2];
    m[10] = (1.0f - 2.0f * (xx + yy)) * scale[2];
    m[11] = 0.0f;
    m[12] = translation[0];
    m[13] = translation[1];
    m[14] = translation[2];
    m[15] = 1.0f;
}

void transformPoint(const float m[16], float x, float y, float z, float& ox, float& oy, float& oz)
{
    ox = m[0] * x + m[4] * y + m[8] * z + m[12];
    oy = m[1] * x + m[5] * y + m[9] * z + m[13];
    oz = m[2] * x + m[6] * y + m[10] * z + m[14];
}

void transformNormal(const float m[16], float x, float y, float z, float& ox, float& oy, float& oz)
{
    float a00 = m[0];
    float a01 = m[4];
    float a02 = m[8];
    float a10 = m[1];
    float a11 = m[5];
    float a12 = m[9];
    float a20 = m[2];
    float a21 = m[6];
    float a22 = m[10];
    float c00 = a11 * a22 - a12 * a21;
    float c01 = -(a10 * a22 - a12 * a20);
    float c02 = a10 * a21 - a11 * a20;
    float c10 = -(a01 * a22 - a02 * a21);
    float c11 = a00 * a22 - a02 * a20;
    float c12 = -(a00 * a21 - a01 * a20);
    float c20 = a01 * a12 - a02 * a11;
    float c21 = -(a00 * a12 - a02 * a10);
    float c22 = a00 * a11 - a01 * a10;
    float det = a00 * c00 + a01 * c01 + a02 * c02;
    if (det > -1.0e-8f && det < 1.0e-8f)
    {
        ox = x;
        oy = y;
        oz = z;
    }
    else
    {
        float inv = 1.0f / det;
        ox = (c00 * x + c01 * y + c02 * z) * inv;
        oy = (c10 * x + c11 * y + c12 * z) * inv;
        oz = (c20 * x + c21 * y + c22 * z) * inv;
    }
    float length = std::sqrt(ox * ox + oy * oy + oz * oz);
    if (length > 1.0e-8f)
    {
        ox /= length;
        oy /= length;
        oz /= length;
    }
}

int componentCount(const std::string& type)
{
    if (type == "SCALAR")
        return 1;
    if (type == "VEC2")
        return 2;
    if (type == "VEC3")
        return 3;
    if (type == "VEC4")
        return 4;
    if (type == "MAT4")
        return 16;
    return 0;
}

int componentSize(int componentType)
{
    if (componentType == 5120 || componentType == 5121)
        return 1;
    if (componentType == 5122 || componentType == 5123)
        return 2;
    return 4;
}

float readComponent(const std::uint8_t* bytes, int componentType, bool normalized)
{
    if (componentType == 5126)
    {
        float value;
        std::memcpy(&value, bytes, 4);
        return value;
    }
    if (componentType == 5125)
    {
        std::uint32_t value;
        std::memcpy(&value, bytes, 4);
        return static_cast<float>(value);
    }
    if (componentType == 5123)
    {
        std::uint16_t value;
        std::memcpy(&value, bytes, 2);
        return normalized ? value / 65535.0f : static_cast<float>(value);
    }
    if (componentType == 5121)
    {
        return normalized ? bytes[0] / 255.0f : static_cast<float>(bytes[0]);
    }
    if (componentType == 5120)
    {
        int value = static_cast<int>(static_cast<std::int8_t>(bytes[0]));
        return normalized ? std::max(value / 127.0f, -1.0f) : static_cast<float>(value);
    }
    std::int16_t value;
    std::memcpy(&value, bytes, 2);
    return normalized ? std::max(value / 32767.0f, -1.0f) : static_cast<float>(value);
}

struct Accessor
{
    int bufferView = -1;
    int byteOffset = 0;
    int componentType = 0;
    int count = 0;
    std::string type;
    bool normalized = false;
};

struct View
{
    int byteOffset = 0;
    int byteLength = 0;
    int byteStride = 0;
};

bool readElement(const std::vector<std::uint8_t>& bin, const std::vector<View>& views,
                 const Accessor& accessor, int element, float* out, int count)
{
    if (accessor.bufferView < 0 || accessor.bufferView >= (int)views.size())
        return false;
    const View& view = views[accessor.bufferView];
    int size = componentSize(accessor.componentType);
    int stride = view.byteStride > 0 ? view.byteStride : size * count;
    size_t offset = (size_t)view.byteOffset + (size_t)accessor.byteOffset + (size_t)element * (size_t)stride;
    if (offset + (size_t)size * (size_t)count > bin.size())
        return false;
    for (int i = 0; i < count; i++)
        out[i] = readComponent(bin.data() + offset + (size_t)i * (size_t)size, accessor.componentType,
                               accessor.normalized);
    return true;
}
} // namespace

bool ModelLoader::LoadModel(const std::string& path)
{
    model = ModelMesh();
    model.path = path;
    std::ifstream file(ResolveAssetPath(path), std::ios::binary);
    if (!file)
        return false;
    std::vector<std::uint8_t> bytes((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    if (bytes.size() < 20)
        return false;
    std::uint32_t magic = 0;
    std::uint32_t version = 0;
    std::uint32_t length = 0;
    std::memcpy(&magic, bytes.data(), 4);
    std::memcpy(&version, bytes.data() + 4, 4);
    std::memcpy(&length, bytes.data() + 8, 4);
    if (magic != 0x46546C67 || version != 2 || length > bytes.size())
        return false;
    std::string jsonText;
    std::vector<std::uint8_t> bin;
    size_t cursor = 12;
    while (cursor + 8 <= bytes.size() && cursor + 8 <= length)
    {
        std::uint32_t chunkLength = 0;
        char chunkType[4];
        std::memcpy(&chunkLength, bytes.data() + cursor, 4);
        std::memcpy(chunkType, bytes.data() + cursor + 4, 4);
        cursor += 8;
        if (cursor + chunkLength > bytes.size())
            return false;
        if (std::memcmp(chunkType, "JSON", 4) == 0)
            jsonText.assign(reinterpret_cast<const char*>(bytes.data() + cursor), chunkLength);
        else if (std::memcmp(chunkType, "BIN\0", 4) == 0)
            bin.assign(bytes.begin() + cursor, bytes.begin() + cursor + chunkLength);
        cursor += chunkLength;
    }
    if (jsonText.empty() || bin.empty())
        return false;
    Json root;
    if (!JsonReader(jsonText).parse(root) || root.type != Json::Object)
        return false;
    const Json* viewJson = root.field("bufferViews");
    const Json* accessorJson = root.field("accessors");
    const Json* meshJson = root.field("meshes");
    const Json* nodeJson = root.field("nodes");
    if (viewJson == nullptr || accessorJson == nullptr || meshJson == nullptr || nodeJson == nullptr)
        return false;
    if (viewJson->type != Json::Array || accessorJson->type != Json::Array || meshJson->type != Json::Array ||
        nodeJson->type != Json::Array)
        return false;
    std::vector<View> views;
    for (const Json& item : viewJson->array)
    {
        View view;
        view.byteOffset = jsonInt(item, "byteOffset", 0);
        view.byteLength = jsonInt(item, "byteLength", 0);
        view.byteStride = jsonInt(item, "byteStride", 0);
        views.push_back(view);
    }
    std::vector<Accessor> accessors;
    for (const Json& item : accessorJson->array)
    {
        Accessor accessor;
        accessor.bufferView = jsonInt(item, "bufferView", -1);
        accessor.byteOffset = jsonInt(item, "byteOffset", 0);
        accessor.componentType = jsonInt(item, "componentType", 0);
        accessor.count = jsonInt(item, "count", 0);
        const Json* type = item.field("type");
        if (type == nullptr || type->type != Json::String)
            return false;
        accessor.type = type->text;
        const Json* normalized = item.field("normalized");
        accessor.normalized = normalized != nullptr && normalized->type == Json::Bool && normalized->boolean;
        accessors.push_back(accessor);
    }
    std::vector<std::array<float, 4>> colors;
    if (const Json* materials = root.field("materials"))
    {
        if (materials->type != Json::Array)
            return false;
        for (const Json& material : materials->array)
        {
            std::array<float, 4> color = {1.0f, 1.0f, 1.0f, 1.0f};
            const Json* pbr = material.field("pbrMetallicRoughness");
            if (pbr != nullptr)
                jsonVec(pbr->field("baseColorFactor"), color.data(), 4);
            colors.push_back(color);
        }
    }
    const int nodeCount = (int)nodeJson->array.size();
    model.nodes.resize(nodeCount);
    std::vector<float> local(nodeCount * 16);
    std::vector<float> world(nodeCount * 16);
    std::vector<int> meshOf(nodeCount, -1);
    for (int i = 0; i < nodeCount; i++)
    {
        const Json& node = nodeJson->array[i];
        ModelNode& stored = model.nodes[i];
        stored.parent = -1;
        const Json* name = node.field("name");
        if (name != nullptr && name->type == Json::String)
            stored.name = name->text;
        float translation[3] = {0.0f, 0.0f, 0.0f};
        float rotation[4] = {0.0f, 0.0f, 0.0f, 1.0f};
        float scale[3] = {1.0f, 1.0f, 1.0f};
        jsonVec(node.field("translation"), translation, 3);
        jsonVec(node.field("rotation"), rotation, 4);
        jsonVec(node.field("scale"), scale, 3);
        stored.translation[0] = translation[0];
        stored.translation[1] = translation[1];
        stored.translation[2] = translation[2];
        stored.rotation[0] = rotation[0];
        stored.rotation[1] = rotation[1];
        stored.rotation[2] = rotation[2];
        stored.rotation[3] = rotation[3];
        stored.scale[0] = scale[0];
        stored.scale[1] = scale[1];
        stored.scale[2] = scale[2];
        if (!jsonVec(node.field("matrix"), &local[i * 16], 16))
            fromTrs(translation, rotation, scale, &local[i * 16]);
        meshOf[i] = jsonInt(node, "mesh", -1);
    }
    for (int i = 0; i < nodeCount; i++)
    {
        const Json* children = nodeJson->array[i].field("children");
        if (children == nullptr)
            continue;
        if (children->type != Json::Array)
            return false;
        for (const Json& child : children->array)
        {
            int index = child.asInt(-1);
            if (index < 0 || index >= nodeCount)
                return false;
            model.nodes[index].parent = i;
        }
    }
    std::vector<char> ready(nodeCount, 0);
    for (int i = 0; i < nodeCount; i++)
    {
        int cursorNode = i;
        std::vector<int> chain;
        while (cursorNode >= 0 && !ready[cursorNode])
        {
            chain.push_back(cursorNode);
            cursorNode = model.nodes[cursorNode].parent;
        }
        for (int step = (int)chain.size() - 1; step >= 0; step--)
        {
            int index = chain[step];
            int parent = model.nodes[index].parent;
            if (parent < 0)
                std::memcpy(&world[index * 16], &local[index * 16], sizeof(float) * 16);
            else
                multiply(&world[parent * 16], &local[index * 16], &world[index * 16]);
            ready[index] = 1;
        }
    }
    for (int i = 0; i < nodeCount; i++)
    {
        if (meshOf[i] < 0)
            continue;
        if (meshOf[i] >= (int)meshJson->array.size())
            return false;
        const Json& mesh = meshJson->array[meshOf[i]];
        const Json* primitives = mesh.field("primitives");
        if (primitives == nullptr || primitives->type != Json::Array)
            return false;
        for (const Json& primitive : primitives->array)
        {
            const Json* attributes = primitive.field("attributes");
            if (attributes == nullptr)
                return false;
            const Json* positionRef = attributes->field("POSITION");
            if (positionRef == nullptr)
                return false;
            int positionIndex = positionRef->asInt(-1);
            int normalIndex = -1;
            if (const Json* normalRef = attributes->field("NORMAL"))
                normalIndex = normalRef->asInt(-1);
            if (positionIndex < 0 || positionIndex >= (int)accessors.size())
                return false;
            const Accessor& position = accessors[positionIndex];
            if (componentCount(position.type) != 3)
                return false;
            ModelPart part;
            const Json* meshName = mesh.field("name");
            if (meshName != nullptr && meshName->type == Json::String)
                part.name = meshName->text;
            else
                part.name = model.nodes[i].name;
            std::array<float, 4> color = {1.0f, 1.0f, 1.0f, 1.0f};
            int materialIndex = jsonInt(primitive, "material", -1);
            if (materialIndex >= 0 && materialIndex < (int)colors.size())
                color = colors[materialIndex];
            std::vector<std::uint32_t> source;
            const Json* indexRef = primitive.field("indices");
            if (indexRef != nullptr)
            {
                int indexAccessor = indexRef->asInt(-1);
                if (indexAccessor < 0 || indexAccessor >= (int)accessors.size())
                    return false;
                const Accessor& indices = accessors[indexAccessor];
                source.resize(indices.count);
                for (int element = 0; element < indices.count; element++)
                {
                    float value = 0.0f;
                    if (!readElement(bin, views, indices, element, &value, 1))
                        return false;
                    source[element] = static_cast<std::uint32_t>(value);
                }
            }
            else
            {
                source.resize(position.count);
                for (int element = 0; element < position.count; element++)
                    source[element] = static_cast<std::uint32_t>(element);
            }
            std::vector<int> remap(position.count, -1);
            for (std::uint32_t index : source)
            {
                if (index >= (std::uint32_t)position.count)
                    return false;
                if (remap[index] >= 0)
                {
                    part.indices.push_back(static_cast<std::uint32_t>(remap[index]));
                    continue;
                }
                float point[3];
                if (!readElement(bin, views, position, (int)index, point, 3))
                    return false;
                float normal[3] = {0.0f, 1.0f, 0.0f};
                if (normalIndex >= 0)
                {
                    if (normalIndex >= (int)accessors.size())
                        return false;
                    if (!readElement(bin, views, accessors[normalIndex], (int)index, normal, 3))
                        return false;
                }
                ModelVertex vertex;
                transformPoint(&world[i * 16], point[0], point[1], point[2], vertex.px, vertex.py, vertex.pz);
                transformNormal(&world[i * 16], normal[0], normal[1], normal[2], vertex.nx, vertex.ny,
                                vertex.nz);
                vertex.r = color[0];
                vertex.g = color[1];
                vertex.b = color[2];
                vertex.a = color[3];
                remap[index] = (int)part.vertices.size();
                part.indices.push_back(static_cast<std::uint32_t>(part.vertices.size()));
                part.vertices.push_back(vertex);
            }
            if (part.indices.size() % 3 != 0)
                return false;
            model.nodes[i].part = (int)model.parts.size();
            model.vertexCount += (int)part.vertices.size();
            model.triangleCount += (int)part.indices.size() / 3;
            model.parts.push_back(std::move(part));
        }
    }
    if (model.parts.empty() || model.triangleCount <= 0)
        return false;
    model.valid = true;
    return true;
}

const ModelMesh& ModelLoader::GetModel() const
{
    return model;
}
} // namespace CyberSkate
