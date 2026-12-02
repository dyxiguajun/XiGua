"""Run a synthetic health-attribution fixture on two pinned LiteLLM source releases."""

import argparse
import ast
import hashlib
from pathlib import Path
from typing import Final, Mapping

REFERENCES = {
    "1.103.2": "78b387b2694cc00f7e69fb507770bdf37a5c5be8c2880b2a997c002123f27694",
    "1.106.0": "e40f0658bf8de1cc538e117ba748f4368e4bd0240f043f3b0c8335ef5dd0c1d5",
}
MAPPING = "_build_model_param_to_info_mapping"
AGGREGATE = "_aggregate_health_check_results"
FUNCTIONS = {MAPPING, AGGREGATE, "_model_infos_for_endpoint"}


def load_pinned_functions(path, version):
    source = Path(path).read_bytes()
    if hashlib.sha256(source).hexdigest() != REFERENCES[version]:
        raise ValueError(f"{version}: unexpected source SHA-256")
    tree = ast.parse(source, filename=str(path))
    functions = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in FUNCTIONS]
    module = ast.Module(body=functions, type_ignores=[])
    namespace = {"Final": Final, "Mapping": Mapping}
    exec(compile(module, str(path), "exec", dont_inherit=True), namespace)
    return namespace[MAPPING], namespace[AGGREGATE]


def run_fixture(path, version):
    build_mapping, aggregate = load_pinned_functions(path, version)
    model = "fixture/shared"
    deployments = [
        {"model_name": "display-name", "litellm_params": {"model": model}, "model_info": {"id": identity}}
        for identity in ("a", "b")
    ]
    mapping = build_mapping(deployments)

    def check(healthy=(), unhealthy=()):
        return {
            identity: (value["healthy_count"], value["unhealthy_count"])
            for (identity, _), value in aggregate(mapping, healthy, unhealthy).items()
        }

    split = check(
        healthy=[{"model": model, "model_id": "a"}],
        unhealthy=[{"model": model, "model_id": "b", "error": "fixture failure"}],
    )
    unknown = check(healthy=[{"model": model, "model_id": "unregistered"}])
    missing = check(healthy=[{"model": model}])

    expected_split = {"a": (1, 0), "b": (0, 1)} if version == "1.106.0" else {"a": (1, 1), "b": (1, 1)}
    expected_missing = {"a": (1, 0), "b": (1, 0)}
    expected_unknown = {} if version == "1.106.0" else expected_missing
    if (split, unknown, missing) != (expected_split, expected_unknown, expected_missing):
        raise AssertionError(f"{version}: unexpected observations")
    print(f"{version} split={split} unknown={unknown} missing={missing}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("old_source")
    parser.add_argument("new_source")
    args = parser.parse_args()
    run_fixture(args.old_source, "1.103.2")
    run_fixture(args.new_source, "1.106.0")
