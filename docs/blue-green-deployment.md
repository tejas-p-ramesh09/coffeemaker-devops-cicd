# CoffeeMaker Blue-Green Production Deployment

## Overview

CoffeeMaker uses Docker, Nginx, and Ansible to deploy application releases using a Blue-Green deployment strategy.

Two production containers, `coffeemaker-blue` and `coffeemaker-green`, run on a dedicated Docker network. Nginx directs production requests to one container at a time.

When deploying a release, Ansible updates the inactive container, verifies that it is healthy, and switches Nginx traffic to it. If a post-switch check fails, Ansible restores the previous backend.

Production is available on port `8080`. Staging runs separately on port `3000`.

## Architecture

| Component | Configuration |
|---|---|
| Docker image | `jmuthuk/coffee-delivery-service` |
| Blue container | `coffeemaker-blue` |
| Green container | `coffeemaker-green` |
| Production network | `coffeemaker-production` |
| Nginx container | `coffeemaker-nginx` |
| Production port | `8080` |
| Application port | `3000` |

Only Nginx publishes the production port. The Blue and Green application containers communicate with Nginx through the production Docker network.

Nginx reads the active backend from `active-upstream.conf`. The upstream directory is mounted into the Nginx container so changes made by Ansible remain visible after the configuration file is replaced.

## Prerequisites

- Ubuntu host with Docker installed and accessible to the deployment user.
- Ansible with the `community.docker` collection.
- Access to the published CoffeeMaker Docker image.
- A configured production inventory.
- A running Nginx container and production Docker network.

The tested Ubuntu VM uses the Ansible virtual environment at:

`/home/tpavula/coffeemaker-ansible-venv`

The production inventory is:

`ansible/inventory/production-local.ini`

It uses a local Ansible connection because the deployment runs directly on the production VM.

## Initialize Production

The initial production environment is configured using:

`ansible/playbooks/production.yml`

The playbook prepares the production Docker network, starts the initial Blue application container, and configures Nginx routing.

The deployment requires a specific Docker image tag. The release image should use a published Git commit SHA instead of the mutable `latest` tag.

## Blue-Green Release Process

The release playbook is:

`ansible/playbooks/blue-green-release.yml`

The deployment follows these steps:

1. Read the current Nginx upstream to identify whether Blue or Green is active.
2. Select the inactive container as the deployment target.
3. Pull the requested Docker image.
4. Deploy the image to the inactive container.
5. Wait until the container is healthy.
6. Verify the inactive container's `/health` and `/coffees` endpoints.
7. Back up the current Nginx upstream configuration.
8. Update the active upstream to the new container.
9. Validate and reload Nginx.
10. Verify the production health endpoint, coffee menu, and actual backend address.

A deployment is considered successful only after the post-switch checks pass.

### Manual Release Command

From the repository root on the Ubuntu VM:

```bash
~/coffeemaker-ansible-venv/bin/ansible-playbook \
  -i ansible/inventory/production-local.ini \
  ansible/playbooks/blue-green-release.yml \
  -e "coffeemaker_image_tag=<PUBLISHED_COMMIT_SHA>"
```

Replace `<PUBLISHED_COMMIT_SHA>` with the exact image tag available on Docker Hub.

## Automatic Rollback

The release playbook uses Ansible's `block` and `rescue` handling.

If a task fails during traffic switching or post-switch verification, the rescue tasks:

1. Restore the backed-up Nginx upstream configuration.
2. Validate the restored Nginx configuration.
3. Reload Nginx.
4. Check that production returns a healthy response.
5. Verify that Nginx is routing requests to the previous backend.
6. Report the deployment as failed, even when rollback succeeds.

This allows the CI/CD pipeline to distinguish a successful deployment from a failed deployment that recovered.

### Controlled Rollback Test

The release playbook supports an opt-in rollback test:

```bash
~/coffeemaker-ansible-venv/bin/ansible-playbook \
  -i ansible/inventory/production-local.ini \
  ansible/playbooks/blue-green-release.yml \
  -e "coffeemaker_image_tag=<PUBLISHED_COMMIT_SHA>" \
  -e "blue_green_test_rollback=true"
```

This option deliberately fails after the new backend has been verified. The failure triggers Ansible's rollback handler.

Use this option only for controlled testing. It is not intended for normal deployments.

## GitHub Actions Integration

CoffeeMaker uses separate workflows for automated staging and manually initiated production releases.

### Automated Build and Staging

The workflow `.github/workflows/docker-publish.yml`:

1. Runs after successful Security checks triggered by a push to `main`.
2. Builds and publishes a Docker image tagged with the selected commit SHA.
3. Deploys the image to staging.
4. Runs Ansible health and API smoke tests.

### Manual Production Release

Production deployment is defined in `.github/workflows/deploy-production.yml`.

An authorized team member starts the workflow from GitHub Actions and provides the full Git commit SHA of the image to deploy.

Before deployment, the workflow checks:

1. The supplied SHA matches the latest commit on `main`.
2. A successful Security push workflow exists for that SHA.
3. A successful Docker Publish workflow identifies that image SHA.
4. Docker Build & Push and Deploy to Staging completed successfully.

If validation passes, Ansible deploys the image to the inactive Blue-Green container, performs health checks, switches Nginx traffic, and automatically restores the previous backend if post-switch verification fails.

This provides a deliberate manual release step without depending on GitHub Environment required-reviewer protection.

The manual production workflow has not yet been tested through GitHub Actions. Its release-history checks require live validation before production use.

## Verify Production

Check the running containers:

```bash
docker ps
```

Check the active upstream:

```bash
cat ~/coffeemaker-production/nginx/active-upstream.conf
```

Check production health and identify the backend receiving requests:

```bash
curl -sS -D - -o /dev/null http://127.0.0.1:8080/health \
  | grep -iE 'HTTP/|X-Backend-Server'
```

A successful response returns HTTP 200. The `X-Backend-Server` header identifies the backend address used by Nginx.

Check the Nginx configuration:

```bash
docker exec coffeemaker-nginx nginx -t
```

## Testing Results

The Blue-Green deployment was tested on the CSC519 Ubuntu VM on November 7, 2026.

### Successful Traffic Switch

Ansible deployed to the inactive Green container and switched production traffic from Blue to Green.

Results:

- Ansible: `ok=27`, `changed=2`, `failed=0`.
- Production `/health`: HTTP 200.
- Active backend after switching: `192.168.12.68:3000` (Green).
- Nginx upstream configuration: `server coffeemaker-green:3000;`.

### Automatic Rollback

A controlled post-switch failure was introduced while Green was active.

Ansible successfully switched traffic to Blue and verified the new backend. The intentional failure then triggered the rescue tasks.

Results:

- Ansible: `ok=32`, `changed=5`, `rescued=1`, `failed=1`.
- Previous Green upstream restored.
- Nginx configuration validated and reloaded.
- Production `/health`: HTTP 200.
- Final active backend: `192.168.12.68:3000` (Green).

The reported Ansible failure was intentional. The rollback itself completed successfully.

Both tests used the same Docker image tag, so they establish that traffic switching and post-switch rollback work. Deployment of a genuinely newer application image and the full GitHub Actions production pipeline still require testing.

## Current Status

Blue-Green deployment, Nginx traffic switching, application health checks, and automatic post-switch rollback have been verified through manual Ansible execution on Ubuntu.

The manual production deployment workflow has been implemented but has not yet been tested through GitHub Actions. Release-history validation, deployment with a newer Docker image, and final pipeline integration testing remain pending.
